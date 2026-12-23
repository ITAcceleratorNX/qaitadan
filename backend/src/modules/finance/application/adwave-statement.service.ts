import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { createHash } from 'node:crypto';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
import {
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { Clock } from '../../../platform/time/clock';
import {
  blockers,
  carryoverKey,
  isLocked,
  nextStatus,
  plannedCarryovers,
  snapshotTotals,
  totalsMismatch,
  type StatementSnapshot,
  type StatementStatus,
  type StatementTransition,
} from '../domain/adwave-statement';
import { AdwavePayrollChanges } from './adwave-payroll-changes';
import { AdwavePayrollService } from './adwave-payroll.service';
import { AdwaveStatementSnapshots } from './adwave-statement-snapshots';

export interface FormRequest {
  readonly directionId?: string;
  readonly month: BusinessDate;
  /** Запуск 2.2, из которого собирается версия; по умолчанию — действующий */
  readonly runId?: string;
}

export interface TransitionRequest {
  /** Номер версии, которую видел пользователь */
  readonly revision: number;
  readonly reason?: string | null;
  /** Утверждение и закрытие: тот же ключ возвращает прежнее решение */
  readonly idempotencyKey?: string | null;
}

/** Право на каждый переход (ТЗ 2.3–2.4 §5): подготовка, решение, закрытие — раздельно. */
export const TRANSITION_PERMISSION: Record<StatementTransition, Permission> = {
  SUBMIT: P.ACCRUAL_CALCULATE,
  RETURN: P.ACCRUAL_APPROVE,
  APPROVE: P.ACCRUAL_APPROVE,
  CLOSE: P.ACCRUAL_PERIOD_CLOSE,
};

const day = utcToBusinessDate;

/**
 * Ведомость AdWave за месяц (ТЗ 2.3–2.4): формирование из запуска 2.2, проверка,
 * утверждение целиком и закрытие с переносом остатков. Суммы — из зафиксированного снимка,
 * повторного расчёта в ведомости нет. Каждый переход — строка журнала с автором, временем,
 * версией, прежним и новым статусом и основанием.
 */
@Injectable()
export class AdwaveStatementService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly payroll: AdwavePayrollService,
    private readonly snapshots: AdwaveStatementSnapshots,
    private readonly changes: AdwavePayrollChanges,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  /**
   * «Сформировать из расчёта 2.2»: первая версия или следующая — по новому запуску.
   * Тот же запуск возвращает текущую версию без дубля. Сформировать можно только черновик.
   */
  async form(access: AccessContext, request: FormRequest) {
    const directionId = await this.payroll.direction(
      access,
      P.ACCRUAL_CALCULATE,
      request.directionId,
    );
    const month = firstDayOfMonth(request.month);
    return this.txHost.withTransaction(async () => {
      await this.changes.lock(directionId);
      return this.formVersion(directionId, month, access.userId, request.runId);
    });
  }

  /**
   * Следующая версия черновика после автоматического пересчёта (ТЗ 2.5 §3): прежняя
   * версия остаётся для сравнения. Ведомость не создаётся и на проверку не передаётся.
   */
  async refreshDraft(
    directionId: string,
    month: BusinessDate,
    actorId: string,
  ) {
    const statement = await this.txHost.tx.adwavePayrollStatement.findUnique({
      where: {
        directionId_month: { directionId, month: businessDateToUtc(month) },
      },
      select: { status: true },
    });
    if (statement?.status !== 'DRAFT') return null;
    return this.formVersion(directionId, month, actorId);
  }

  private async formVersion(
    directionId: string,
    month: BusinessDate,
    actorId: string,
    runId?: string,
  ) {
    const db = this.txHost.tx;
    const [active] = await db.$queryRaw<{ id: string }[]>`
        SELECT id FROM adwave_payroll_runs
        WHERE direction_id = ${directionId}::uuid AND month = ${businessDateToUtc(month)}
          AND status <> 'SUPERSEDED'
        FOR SHARE`;
    if (!active) throw new DomainError('ADWAVE_STATEMENT_NO_RUN');
    if (runId && runId !== active.id)
      throw new DomainError('ADWAVE_STATEMENT_CONFLICT', {
        currentRunId: active.id,
      });
    const [locked] = await db.$queryRaw<
      {
        id: string;
        status: StatementStatus;
        revision: number;
        run_id: string;
      }[]
    >`
        SELECT id, status, revision, run_id FROM adwave_payroll_statements
        WHERE direction_id = ${directionId}::uuid AND month = ${businessDateToUtc(month)}
        FOR UPDATE`;
    if (locked && locked.run_id === active.id) return { id: locked.id };
    if (locked && isLocked(locked.status))
      throw new DomainError('ADWAVE_STATEMENT_LOCKED');
    if (locked && locked.status !== 'DRAFT')
      throw new DomainError('ADWAVE_STATEMENT_TRANSITION', {
        action: 'FORM',
        status: locked.status,
      });
    const snapshot = await this.snapshots.build(active.id);
    const run = await db.adwavePayrollRun.findUniqueOrThrow({
      where: { id: active.id },
      select: { issueCount: true },
    });
    const revision = (locked?.revision ?? 0) + 1;
    const statement = locked
      ? await db.adwavePayrollStatement.update({
          where: { id: locked.id },
          data: {
            revision,
            runId: active.id,
            version: { increment: 1 },
          },
        })
      : await db.adwavePayrollStatement.create({
          data: {
            directionId,
            month: businessDateToUtc(month),
            revision,
            runId: active.id,
          },
        });
    await db.adwavePayrollStatementVersion.create({
      data: {
        statementId: statement.id,
        revision,
        runId: active.id,
        content: json(snapshot),
        totals: json(snapshotTotals(snapshot)),
        employeeCount: snapshot.employees.length,
        issueCount: run.issueCount,
        createdById: actorId,
      },
    });
    await db.adwavePayrollStatementEvent.create({
      data: {
        statementId: statement.id,
        revision,
        fromStatus: locked ? 'DRAFT' : null,
        toStatus: 'DRAFT',
        actorId,
        reason: `Сформирована версия ${String(revision)} из расчёта от ${snapshot.run.calculatedOn}`,
      },
    });
    await this.audit.record({
      action: locked ? 'UPDATE' : 'CREATE',
      entityType: 'AdwavePayrollStatement',
      entityId: statement.id,
      changes: {
        revision: { from: locked?.revision ?? null, to: revision },
        runId: { from: locked?.run_id ?? null, to: active.id },
      },
    });
    return { id: statement.id };
  }

  /** Передать, вернуть, утвердить или закрыть: всё действие — по всей ведомости. */
  async transition(
    access: AccessContext,
    id: string,
    action: StatementTransition,
    request: TransitionRequest,
  ) {
    const permission = TRANSITION_PERMISSION[action];
    const head = await this.txHost.tx.adwavePayrollStatement.findUnique({
      where: { id },
      select: { directionId: true },
    });
    if (!head || !access.allows(permission, head.directionId, {}))
      throw new DomainError('NOT_FOUND');
    const reason = request.reason?.trim() || null;
    if (action === 'RETURN' && !reason)
      throw new DomainError('ADWAVE_STATEMENT_REASON_REQUIRED');
    const key = request.idempotencyKey ?? null;
    const requestHash = key
      ? createHash('sha256')
          .update(JSON.stringify({ id, action, revision: request.revision }))
          .digest('hex')
      : null;
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await this.changes.lock(head.directionId);
      if (key) {
        const repeat = await db.adwavePayrollStatementEvent.findFirst({
          where: {
            statementId: id,
            actorId: access.userId,
            idempotencyKey: key,
          },
        });
        if (repeat) {
          if (repeat.requestHash !== requestHash)
            throw new DomainError('ADWAVE_PAYROLL_KEY_REUSED');
          return { id };
        }
      }
      const [row] = await db.$queryRaw<
        {
          status: StatementStatus;
          revision: number;
          run_id: string;
          month: Date;
          direction_id: string;
        }[]
      >`
        SELECT status, revision, run_id, month, direction_id FROM adwave_payroll_statements
        WHERE id = ${id}::uuid FOR UPDATE`;
      if (!row) throw new DomainError('NOT_FOUND');
      if (row.revision !== request.revision)
        throw new DomainError('ADWAVE_STATEMENT_CONFLICT', {
          revision: row.revision,
        });
      const to = nextStatus(action, row.status);
      const snapshot = await this.content(id, row.revision);
      if (action === 'SUBMIT' || action === 'APPROVE') {
        const found = await this.blockersOf(row.run_id, snapshot);
        // Правка, которую ещё не заметила отметка: сверка с текущими данными (ТЗ 2.5 §3)
        if (
          !found.length &&
          !(await this.current(row.direction_id, day(row.month)))
        )
          found.push('RUN_STALE');
        if (found.length)
          throw new DomainError('ADWAVE_STATEMENT_BLOCKED', {
            blockers: found,
          });
      }
      const now = this.clock.now();
      let carried = 0;
      if (action === 'CLOSE')
        carried = await this.carryOver(
          id,
          row.direction_id,
          row.revision,
          snapshot,
        );
      await db.adwavePayrollStatement.update({
        where: { id },
        data: {
          status: to,
          version: { increment: 1 },
          ...(action === 'APPROVE'
            ? { approvedById: access.userId, approvedAt: now }
            : {}),
          ...(action === 'CLOSE'
            ? { closedById: access.userId, closedAt: now }
            : {}),
        },
      });
      await db.adwavePayrollStatementEvent.create({
        data: {
          statementId: id,
          revision: row.revision,
          fromStatus: row.status,
          toStatus: to,
          actorId: access.userId,
          reason:
            reason ??
            (action === 'CLOSE'
              ? `Месяц закрыт, переносов: ${String(carried)}`
              : null),
          idempotencyKey: key,
          requestHash,
        },
      });
      await this.audit.record({
        action: 'UPDATE',
        entityType: 'AdwavePayrollStatement',
        entityId: id,
        changes: { status: { from: row.status, to } },
        ...(reason ? { reason } : {}),
      });
      return { id };
    });
  }

  /** Действующий запуск совпадает с результатом по данным на этот момент. */
  private async current(directionId: string, month: BusinessDate) {
    const [run] = await this.changes.activeRuns(directionId, [month]);
    if (!run) return false;
    if (run.resultHash === null) return true;
    const { hash } = await this.changes.evaluate(directionId, month, run);
    return hash === run.resultHash;
  }

  /** Снимок версии из базы. */
  async content(id: string, revision: number) {
    const version =
      await this.txHost.tx.adwavePayrollStatementVersion.findUniqueOrThrow({
        where: { statementId_revision: { statementId: id, revision } },
        select: { content: true },
      });
    return version.content as unknown as StatementSnapshot;
  }

  /**
   * Что мешает передать или утвердить (§3): версия собрана не из действующего запуска,
   * данные изменились, есть пропуски расчёта, итог не совпадает с точными строками.
   */
  async blockersOf(runId: string, snapshot: StatementSnapshot) {
    const run = await this.txHost.tx.adwavePayrollRun.findUniqueOrThrow({
      where: { id: runId },
      select: { status: true, staleAt: true, issueCount: true, totals: true },
    });
    const totals = run.totals as {
      preliminary: string;
      monthTotal: string;
      future: string;
    };
    return blockers({
      runCurrent: run.status !== 'SUPERSEDED',
      runStale: run.staleAt !== null,
      runIssues: run.issueCount,
      totalsMatch: totalsMismatch(snapshot, totals).length === 0,
    });
  }

  /**
   * Перенос остатков при закрытии (§4): каждой будущей части — запись с источником,
   * получателем, ролью, проектом, периодом и целевым месяцем. Утверждённый или закрытый
   * целевой месяц с другой суммой останавливает закрытие; черновик целевого месяца с другой
   * суммой помечается «Нужен пересчёт». Всё — в транзакции закрытия.
   */
  private async carryOver(
    statementId: string,
    directionId: string,
    revision: number,
    snapshot: StatementSnapshot,
  ) {
    const db = this.txHost.tx;
    const planned = plannedCarryovers(snapshot);
    const months = [...new Set(planned.map((p) => p.targetMonth))].sort();
    for (const target of months) {
      const own = planned.filter((p) => p.targetMonth === target);
      const statement = await db.adwavePayrollStatement.findUnique({
        where: {
          directionId_month: { directionId, month: businessDateToUtc(target) },
        },
        select: { id: true, status: true, revision: true, runId: true },
      });
      if (statement && isLocked(statement.status)) {
        const fixed = await this.content(statement.id, statement.revision);
        const amounts = partAmounts(fixed, target);
        const mismatch = own.find(
          (p) => !sameAmount(amounts.get(carryoverKey(p)), p.part.amount),
        );
        if (mismatch)
          throw new DomainError('ADWAVE_STATEMENT_TARGET_LOCKED', {
            month: target,
            employeeId: mismatch.employeeId,
            projectId: mismatch.projectId,
          });
        continue;
      }
    }
    const month = firstDayOfMonth(snapshot.month);
    // Перенос с тем же ключом уже есть — закрепляется существующая запись; другая сумма
    // останавливает закрытие: зафиксированную сумму не меняют, нужна поправка на разницу
    const existing = planned.length
      ? await db.adwavePayrollCarryover.findMany({
          where: {
            OR: planned.map((p) => ({
              periodId: p.periodId,
              assignmentId: p.assignmentId,
              targetMonth: businessDateToUtc(p.targetMonth),
            })),
          },
          select: {
            periodId: true,
            assignmentId: true,
            targetMonth: true,
            amount: true,
          },
        })
      : [];
    const known = new Map(
      existing.map((c) => [
        carryoverKey({ ...c, targetMonth: day(c.targetMonth) }),
        c.amount.toString(),
      ]),
    );
    const differs = planned.find(
      (p) =>
        known.has(carryoverKey(p)) &&
        !sameAmount(known.get(carryoverKey(p)), p.part.amount),
    );
    if (differs)
      throw new DomainError('ADWAVE_STATEMENT_TARGET_LOCKED', {
        month: differs.targetMonth,
        employeeId: differs.employeeId,
        projectId: differs.projectId,
      });
    const fresh = planned.filter((p) => !known.has(carryoverKey(p)));
    if (fresh.length)
      await db.adwavePayrollCarryover.createMany({
        data: fresh.map((p) => ({
          directionId,
          statementId,
          sourceRevision: revision,
          sourceMonth: businessDateToUtc(month),
          targetMonth: businessDateToUtc(p.targetMonth),
          periodId: p.periodId,
          projectId: p.projectId,
          assignmentId: p.assignmentId,
          employeeId: p.employeeId,
          projectRoleId: p.projectRoleId,
          roleCode: p.roleCode,
          periodStartsOn: businessDateToUtc(p.periodStartsOn),
          fromDay: businessDateToUtc(p.part.from),
          toDay: businessDateToUtc(p.part.to),
          days: p.part.days,
          periodDays: p.part.periodDays,
          sharePercent: p.part.sharePercent,
          fullAmount: p.fullAmount,
          amount: p.part.amount,
        })),
      });
    // Открытые целевые месяцы берут закреплённую сумму: изменившиеся пересчитываются
    if (fresh.length)
      await this.changes.detect(directionId, {
        type: 'CARRYOVER',
        id: statementId,
      });
    return planned.length;
  }
}

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as object;

const sameAmount = (a: string | undefined, b: string) =>
  a !== undefined && new MoneyDecimal(a).equals(b);

/** Суммы частей месяца в снимке: ключ — период, назначение и месяц. */
function partAmounts(snapshot: StatementSnapshot, month: BusinessDate) {
  const result = new Map<string, string>();
  for (const e of snapshot.employees)
    for (const i of e.items)
      for (const p of i.parts)
        if (p.month === month)
          result.set(
            carryoverKey({
              periodId: i.periodId,
              assignmentId: i.assignmentId,
              targetMonth: p.month,
            }),
            p.amount,
          );
  return result;
}

export { day as statementDay };
