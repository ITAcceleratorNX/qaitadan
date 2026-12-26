import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { createHash, randomUUID } from 'node:crypto';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import {
  businessDateToUtc,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../platform/time/business-date';
import {
  calculateMonthRun,
  PAYROLL_RULES_VERSION,
  RECONCILIATION_RULES,
  toTenge,
  type MonthRun,
  type PayRules,
  type RunIssue,
} from '../domain/adwave-payroll';
import { AdwavePayrollChanges } from './adwave-payroll-changes';
import {
  AdwavePayrollInputs,
  inputHash,
  resultHash,
} from './adwave-payroll-snapshot';
import { AdwavePayrollStaleness } from './adwave-payroll-staleness';
import { totalsOf } from './adwave-payroll-view';

export interface RunRequest {
  readonly directionId?: string;
  readonly month: BusinessDate;
  readonly calculatedOn?: BusinessDate;
  readonly rules?: Partial<PayRules>;
  readonly idempotencyKey: string;
  /** Версия действующего черновика, который заменяется; нет черновика — не указывается */
  readonly expectedVersion?: number;
}

/** Что делать с пропуском: экран ведёт к карточке, где его исправляют. */
const ACTIONS: Record<string, string> = {
  PROJECT_AMOUNT_MISSING: 'EDIT_PERIOD_FACTS',
  SERVICE_MISSING: 'EDIT_PERIOD_FACTS',
  PERIOD_DATES_INVALID: 'EDIT_PERIOD_FACTS',
  SUSPENSION_RULE_MISSING: 'EDIT_PERIOD_FACTS',
  CLIENT_PERIOD_AMBIGUOUS: 'CONFIRM_CLIENT_PERIOD',
  RATE_MISSING: 'EDIT_EMPLOYEE_TERMS',
  RATE_NOT_FIXED: 'RECHECK_RATE',
  SALARY_SCALE_MISSING: 'EDIT_EMPLOYEE_TERMS',
  QUALITY_DECISION_MISSING: 'EDIT_QUALITY',
  QUALITY_INCOMPLETE: 'EDIT_QUALITY',
  QUALITY_SCALE_MISSING: 'EDIT_EMPLOYEE_TERMS',
  SHARE_EXCEEDED: 'EDIT_TEAM',
  CALENDAR_ZERO_DAYS: 'EDIT_CALENDAR',
  OPENING_BALANCE_UNKNOWN: 'ENTER_OPENING_BALANCE',
  ROLE_NOT_CALCULATED: 'ADD_ADJUSTMENT',
};

/** Ключ запуска по заданию: редакция источников даёт ровно один запуск. */
export const REFRESH_KEY_PREFIX = 'refresh:';

export const presentIssue = (
  issue: Omit<RunIssue, 'code'> & { readonly code: string },
) => ({
  ...issue,
  status: 'NEEDS_CLARIFICATION' as const,
  action: ACTIONS[issue.code] ?? null,
});

/**
 * Предварительный расчёт зарплаты AdWave (ТЗ 2.2 §8). Результат — черновик: реестр
 * начислений и закрытые месяцы не меняются. Пересчёт заменяет действующий черновик
 * целиком в одной транзакции; повтор с тем же ключом возвращает прежний запуск.
 */
@Injectable()
export class AdwavePayrollService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly inputs: AdwavePayrollInputs,
    private readonly calendar: BusinessCalendar,
    private readonly audit: AuditWriter,
    private readonly staleness: AdwavePayrollStaleness,
    private readonly changes: AdwavePayrollChanges,
  ) {}

  /** AdWave-направление запроса: указанное или единственное со схемами AdWave. */
  async direction(
    access: AccessContext,
    permission: (typeof P)[keyof typeof P],
    id?: string,
  ) {
    const directionId = await this.active(id);
    if (!access.allows(permission, directionId, {}))
      throw new DomainError('FORBIDDEN');
    return directionId;
  }

  /** Направление, начисления которого читатель видит полностью или только свои. */
  async readable(access: AccessContext, id?: string) {
    const directionId = await this.active(id);
    if (!access.allows(P.ACCRUAL_BASIS_READ, directionId, { SELF: true }))
      throw new DomainError('FORBIDDEN');
    return directionId;
  }

  private async active(id?: string) {
    const rows = await this.txHost.tx.direction.findMany({
      where: { adwavePay: true, isActive: true, ...(id ? { id } : {}) },
      select: { id: true },
    });
    const [row] = rows;
    if (rows.length !== 1 || !row)
      throw new DomainError('ADWAVE_DIRECTION_UNAVAILABLE');
    return row.id;
  }

  /** «Проверить данные»: пропуски со ссылками, начисления не меняются. */
  async check(
    access: AccessContext,
    request: Pick<
      RunRequest,
      'directionId' | 'month' | 'calculatedOn' | 'rules'
    >,
  ) {
    const directionId = await this.direction(
      access,
      P.ACCRUAL_CALCULATE,
      request.directionId,
    );
    const month = firstDayOfMonth(request.month);
    const calculatedOn = request.calculatedOn ?? this.calendar.today();
    const rules = { ...RECONCILIATION_RULES, ...request.rules };
    const input = await this.inputs.input(
      directionId,
      month,
      calculatedOn,
      rules,
    );
    const run = calculateMonthRun(input);
    return {
      directionId,
      month,
      calculatedOn,
      status: run.issues.length ? 'NEEDS_CLARIFICATION' : 'READY',
      employees: run.employees.length,
      issues: await this.named(run.issues.map(presentIssue)),
    };
  }

  /**
   * Имена сотрудника и проекта к пропускам: в списке видно, кого и какой проект
   * исправлять. Только для читателя с правом расчёта, имена — не суммы.
   */
  async named<T extends { employeeId?: string; projectId?: string }>(
    issues: readonly T[],
  ) {
    const db = this.txHost.tx;
    const ids = (key: 'employeeId' | 'projectId') => [
      ...new Set(issues.flatMap((i) => (i[key] ? [i[key]] : []))),
    ];
    const [people, projects] = await Promise.all([
      db.employee.findMany({
        where: { id: { in: ids('employeeId') } },
        select: { id: true, fullName: true },
      }),
      db.project.findMany({
        where: { id: { in: ids('projectId') } },
        select: { id: true, name: true },
      }),
    ]);
    const person = new Map(people.map((p) => [p.id, p.fullName]));
    const project = new Map(projects.map((p) => [p.id, p.name]));
    return issues.map((i) => ({
      ...i,
      ...(i.employeeId ? { employeeName: person.get(i.employeeId) } : {}),
      ...(i.projectId ? { projectName: project.get(i.projectId) } : {}),
    }));
  }

  /** «Рассчитать» и «Пересчитать». */
  async run(access: AccessContext, request: RunRequest) {
    const directionId = await this.direction(
      access,
      P.ACCRUAL_CALCULATE,
      request.directionId,
    );
    const month = firstDayOfMonth(request.month);
    const calculatedOn = request.calculatedOn ?? this.calendar.today();
    const rules = { ...RECONCILIATION_RULES, ...request.rules };
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          directionId,
          month,
          calculatedOn,
          rules,
          v: request.expectedVersion ?? null,
        }),
      )
      .digest('hex');
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      const repeat = await db.adwavePayrollRun.findUnique({
        where: {
          actorId_idempotencyKey: {
            actorId: access.userId,
            idempotencyKey: request.idempotencyKey,
          },
        },
      });
      if (repeat) {
        if (repeat.requestHash !== requestHash)
          throw new DomainError('ADWAVE_PAYROLL_KEY_REUSED');
        return this.present(repeat.id);
      }
      await this.changes.lock(directionId);
      await this.staleness.assertMonthOpen(directionId, month);
      const active = await this.lockActive(directionId, month);
      if ((active?.version ?? null) !== (request.expectedVersion ?? null))
        throw new DomainError('ADWAVE_PAYROLL_CONFLICT', {
          currentVersion: active?.version ?? null,
        });
      const id = await this.replace(active?.id ?? null, {
        directionId,
        month,
        calculatedOn,
        rules,
        idempotencyKey: request.idempotencyKey,
        requestHash,
        actorId: access.userId,
      });
      return this.present(id);
    });
  }

  /**
   * Обновление открытого месяца по заданию (ТЗ 2.5 §3): та же функция, что и у кнопки
   * «Пересчитать». Вызывается в транзакции обработчика под блокировкой направления.
   * Данные вернулись к прежним — отметка снимается, лишний запуск не создаётся.
   */
  async refresh(job: {
    readonly directionId: string;
    readonly month: BusinessDate;
    readonly actorId: string;
    readonly idempotencyKey: string;
  }) {
    const db = this.txHost.tx;
    const active = await this.lockActive(job.directionId, job.month);
    if (!active) return null;
    const run = await db.adwavePayrollRun.findUniqueOrThrow({
      where: { id: active.id },
    });
    const { calculatedOn, rules, hash } = await this.changes.evaluate(
      job.directionId,
      job.month,
      run,
    );
    if (hash !== null && hash === run.resultHash) {
      if (run.staleAt)
        await db.adwavePayrollRun.update({
          where: { id: run.id },
          data: { staleAt: null, version: { increment: 1 } },
        });
      await this.changes.complete(job.directionId, job.month, run.id, hash, 0);
      return run.id;
    }
    return this.replace(run.id, {
      directionId: job.directionId,
      month: job.month,
      calculatedOn,
      rules,
      idempotencyKey: job.idempotencyKey,
      requestHash: createHash('sha256')
        .update(job.idempotencyKey)
        .digest('hex'),
      actorId: job.actorId,
    });
  }

  private async lockActive(directionId: string, month: BusinessDate) {
    const [active] = await this.txHost.tx.$queryRaw<
      { id: string; version: number }[]
    >`
      SELECT id, version FROM adwave_payroll_runs
      WHERE direction_id = ${directionId}::uuid AND month = ${businessDateToUtc(month)}
        AND status <> 'SUPERSEDED'
      FOR UPDATE`;
    return active ?? null;
  }

  /** Новый запуск вместо действующего: результат, связь с прежним, журнал и задание. */
  private async replace(
    previousId: string | null,
    meta: {
      directionId: string;
      month: BusinessDate;
      calculatedOn: BusinessDate;
      rules: PayRules;
      idempotencyKey: string;
      requestHash: string;
      actorId: string;
    },
  ) {
    const db = this.txHost.tx;
    const { directionId, month } = meta;
    const input = await this.inputs.input(
      directionId,
      month,
      meta.calculatedOn,
      meta.rules,
    );
    const result = calculateMonthRun(input);
    const hash = resultHash(result);
    const id = randomUUID();
    if (previousId) {
      await this.staleness.withdrawFromReview(
        directionId,
        [month],
        'Месяц пересчитан: сформируйте новую версию ведомости',
        meta.actorId,
      );
      await db.adwavePayrollRun.update({
        where: { id: previousId },
        data: {
          status: 'SUPERSEDED',
          supersededById: id,
          version: { increment: 1 },
        },
      });
    }
    await this.persist(id, result, {
      ...meta,
      inputHash: inputHash(input),
      resultHash: hash,
    });
    await this.audit.record({
      action: 'CREATE',
      entityType: 'AdwavePayrollRun',
      entityId: id,
      changes: {
        month: { from: null, to: month },
        replaces: { from: null, to: previousId },
      },
    });
    await this.changes.complete(
      directionId,
      month,
      id,
      hash,
      previousId ? await this.affected(previousId, id) : null,
    );
    return id;
  }

  /** У скольких сотрудников изменился итог месяца, будущие части или полнота данных. */
  private async affected(previousId: string, nextId: string) {
    const rows = await this.txHost.tx.adwavePayrollEmployee.findMany({
      where: { runId: { in: [previousId, nextId] } },
    });
    const state = new Map<string, Map<string, string>>();
    for (const row of rows) {
      const own = state.get(row.employeeId) ?? new Map<string, string>();
      own.set(
        row.runId,
        JSON.stringify([
          row.preliminary.toString(),
          row.monthTotal.toString(),
          row.future,
          row.issues,
        ]),
      );
      state.set(row.employeeId, own);
    }
    return [...state.values()].filter(
      (own) => own.get(previousId) !== own.get(nextId),
    ).length;
  }

  private async persist(
    id: string,
    run: MonthRun,
    meta: {
      directionId: string;
      month: BusinessDate;
      calculatedOn: BusinessDate;
      rules: PayRules;
      inputHash: string;
      resultHash: string;
      idempotencyKey: string;
      requestHash: string;
      actorId: string;
    },
  ) {
    const db = this.txHost.tx;
    const json = (value: unknown) =>
      JSON.parse(JSON.stringify(value)) as object;
    await db.adwavePayrollRun.create({
      data: {
        id,
        directionId: meta.directionId,
        month: businessDateToUtc(meta.month),
        calculatedOn: businessDateToUtc(meta.calculatedOn),
        rules: json(meta.rules),
        rulesVersion: PAYROLL_RULES_VERSION,
        inputHash: meta.inputHash,
        resultHash: meta.resultHash,
        status: run.issues.length ? 'NEEDS_CLARIFICATION' : 'DRAFT',
        totals: json(totalsOf(run)),
        employeeCount: run.employees.length,
        issueCount: run.issues.length,
        idempotencyKey: meta.idempotencyKey,
        requestHash: meta.requestHash,
        actorId: meta.actorId,
      },
    });
    await db.adwavePayrollEmployee.createMany({
      data: run.employees.map((e) => ({
        runId: id,
        employeeId: e.employeeId,
        newParts: e.newParts,
        incoming: e.incoming,
        openingBalance: e.openingBalance,
        salary: e.salary?.amount ?? '0',
        penalties: e.penalties,
        adjustments: e.adjustments,
        monthTotal: e.monthTotal,
        preliminary: e.preliminary,
        complete: e.complete,
        salaryDetail: e.salary ? json(e.salary) : undefined,
        future: json(e.future),
        issues: json(e.issues),
        adjustmentIds: [...e.adjustmentIds],
      })),
    });
    await db.adwavePayrollItem.createMany({
      data: run.items.map((i) => ({
        runId: id,
        periodId: i.periodId,
        assignmentId: i.assignmentId,
        employeeId: i.employeeId,
        projectId: i.projectId,
        projectRoleId: i.projectRoleId,
        fullAmount: i.result?.amount ?? '0',
        complete: i.issues.length === 0,
        zeroReason: i.result?.zeroReason ?? null,
        components: json(i.result?.lines ?? []),
        issues: json(i.issues),
        inputs: json(i.inputs),
      })),
    });
    // Перенос без пересчитанной строки входит в свод сотрудника, но строки части у него нет
    const priced = new Set(
      run.items.map((i) => `${i.periodId}/${i.assignmentId}`),
    );
    await db.adwavePayrollPart.createMany({
      data: run.parts
        .filter((p) => priced.has(`${p.periodId}/${p.assignmentId}`))
        .map((p) => ({
          runId: id,
          periodId: p.periodId,
          assignmentId: p.assignmentId,
          month: businessDateToUtc(p.month),
          employeeId: p.employeeId,
          fromDay: businessDateToUtc(p.from),
          toDay: businessDateToUtc(p.to),
          days: p.days,
          periodDays: p.periodDays,
          sharePercent: p.sharePercent,
          amount: p.amount,
        })),
    });
  }

  /** Ответ запуска: ID, состояние, число строк и итоги. */
  async present(id: string) {
    const run = await this.txHost.tx.adwavePayrollRun.findUniqueOrThrow({
      where: { id },
    });
    return {
      id: run.id,
      directionId: run.directionId,
      month: firstDayOfMonth(run.month.toISOString().slice(0, 10)),
      calculatedOn: run.calculatedOn.toISOString().slice(0, 10),
      status: run.status,
      stale: run.staleAt !== null,
      version: run.version,
      rulesVersion: run.rulesVersion,
      employeeCount: run.employeeCount,
      issueCount: run.issueCount,
      totals: run.totals,
      automatic: run.idempotencyKey.startsWith(REFRESH_KEY_PREFIX),
      createdAt: run.createdAt.toISOString(),
    };
  }

  /** Сумма до тенге для подписи строки; суммирование — по точным значениям. */
  static tenge = toTenge;
}
