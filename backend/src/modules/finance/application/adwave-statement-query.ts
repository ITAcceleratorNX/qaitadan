import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../platform/http/page';
import {
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { toTenge } from '../domain/adwave-payroll';
import {
  allowedActions,
  diffSnapshots,
  plannedCarryovers,
  snapshotTotals,
  type Abilities,
  type SnapshotEmployee,
  type StatementSnapshot,
} from '../domain/adwave-statement';
import { AdwavePayrollService } from './adwave-payroll.service';
import { AdwaveStatementService } from './adwave-statement.service';

export interface StatementRowsFilter {
  readonly revision?: number;
  readonly employeeId?: string;
  readonly projectId?: string;
  readonly projectRoleId?: string;
  /** Код причины: строки сотрудников с этим замечанием */
  readonly issueCode?: string;
}

const day = utcToBusinessDate;
const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * Чтение ведомости AdWave (ТЗ 2.3–2.4 §5). Полный доступ к основаниям — вся ведомость,
 * итоги и действия; доступ «свои» — только своя строка, без общих итогов и массовых
 * действий. Чужая ведомость — как несуществующая.
 */
@Injectable()
export class AdwaveStatementQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly payroll: AdwavePayrollService,
    private readonly statements: AdwaveStatementService,
  ) {}

  private abilities(access: AccessContext, directionId: string): Abilities {
    return {
      prepare: access.allows(P.ACCRUAL_CALCULATE, directionId, {}),
      approve: access.allows(P.ACCRUAL_APPROVE, directionId, {}),
      close: access.allows(P.ACCRUAL_PERIOD_CLOSE, directionId, {}),
      export: access.allows(P.ACCRUAL_EXPORT, directionId, {}),
      fullAccess: access.allows(P.ACCRUAL_BASIS_READ, directionId, {}),
    };
  }

  /** Строки, доступные читателю: все или только свои. */
  private visible(
    access: AccessContext,
    directionId: string,
    employees: readonly SnapshotEmployee[],
  ) {
    if (access.allows(P.ACCRUAL_BASIS_READ, directionId, {})) return employees;
    if (
      access.employeeId &&
      access.allows(P.ACCRUAL_BASIS_READ, directionId, { SELF: true })
    )
      return employees.filter((e) => e.employeeId === access.employeeId);
    throw new DomainError('NOT_FOUND');
  }

  /** Ведомость месяца: заголовок, итоги, замечания и действия; нет — переход к расчёту. */
  async month(
    access: AccessContext,
    month: BusinessDate,
    directionId?: string,
  ) {
    const id = await this.payroll.direction(
      access,
      P.ACCRUAL_BASIS_READ,
      directionId,
    );
    const db = this.txHost.tx;
    const first = firstDayOfMonth(month);
    const [statement, run] = await Promise.all([
      db.adwavePayrollStatement.findUnique({
        where: {
          directionId_month: {
            directionId: id,
            month: businessDateToUtc(first),
          },
        },
        select: { id: true },
      }),
      db.adwavePayrollRun.findFirst({
        where: {
          directionId: id,
          month: businessDateToUtc(first),
          status: { not: 'SUPERSEDED' },
        },
        select: { id: true },
      }),
    ]);
    const can = this.abilities(access, id);
    return {
      directionId: id,
      month: first,
      currentRun: run ? await this.payroll.present(run.id) : null,
      statement: statement ? await this.get(access, statement.id) : null,
      actions: statement ? [] : allowedActions(null, can, !run),
    };
  }

  async get(access: AccessContext, id: string) {
    const db = this.txHost.tx;
    const row = await db.adwavePayrollStatement.findUnique({
      where: { id },
      include: {
        direction: { select: { name: true } },
        approvedBy: { select: { fullName: true } },
        closedBy: { select: { fullName: true } },
        versions: {
          orderBy: { revision: 'desc' },
          select: {
            revision: true,
            runId: true,
            totals: true,
            employeeCount: true,
            issueCount: true,
            createdAt: true,
            createdBy: { select: { fullName: true } },
          },
        },
        events: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 50,
          include: { actor: { select: { fullName: true } } },
        },
      },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    const snapshot = await this.statements.content(id, row.revision);
    const employees = this.visible(access, row.directionId, snapshot.employees);
    const can = this.abilities(access, row.directionId);
    const found = can.fullAccess
      ? await this.statements.blockersOf(row.runId, snapshot)
      : [];
    const current = row.versions[0];
    const carryovers =
      row.status === 'CLOSED'
        ? await db.adwavePayrollCarryover.count({ where: { statementId: id } })
        : plannedCarryovers(snapshot).length;
    return {
      id: row.id,
      directionId: row.directionId,
      directionName: row.direction.name,
      month: day(row.month),
      status: row.status,
      revision: row.revision,
      runId: row.runId,
      preparedAt: current?.createdAt.toISOString() ?? null,
      preparedByName: current?.createdBy.fullName ?? null,
      approvedAt: iso(row.approvedAt),
      approvedByName: row.approvedBy?.fullName ?? null,
      closedAt: iso(row.closedAt),
      closedByName: row.closedBy?.fullName ?? null,
      needsRecalculation:
        found.includes('RUN_STALE') || found.includes('RUN_SUPERSEDED'),
      // При частичном доступе общие итоги скрыты
      totals: can.fullAccess ? snapshotTotals(snapshot) : null,
      problemRows: can.fullAccess
        ? snapshot.employees.filter((e) => !e.complete).length
        : null,
      carryoverCount: can.fullAccess ? carryovers : null,
      blockers: found,
      issues: can.fullAccess ? snapshot.issues : [],
      visibleEmployees: employees.length,
      actions: allowedActions(row.status, can, found.length > 0),
      versions: can.fullAccess
        ? row.versions.map((v) => ({
            revision: v.revision,
            runId: v.runId,
            employeeCount: v.employeeCount,
            issueCount: v.issueCount,
            preliminary: (v.totals as { preliminary: string }).preliminary,
            createdAt: v.createdAt.toISOString(),
            createdByName: v.createdBy.fullName,
          }))
        : [],
      events: can.fullAccess
        ? row.events.map((e) => ({
            revision: e.revision,
            fromStatus: e.fromStatus,
            toStatus: e.toStatus,
            actorName: e.actor.fullName,
            reason: e.reason,
            createdAt: e.createdAt.toISOString(),
          }))
        : [],
    };
  }

  /** Версия для чтения: по умолчанию действующая. */
  private async version(access: AccessContext, id: string, revision?: number) {
    const row = await this.txHost.tx.adwavePayrollStatement.findUnique({
      where: { id },
      select: { directionId: true, revision: true, status: true, month: true },
    });
    if (
      !row ||
      !access.allows(P.ACCRUAL_BASIS_READ, row.directionId, { SELF: true })
    )
      throw new DomainError('NOT_FOUND');
    const number = revision ?? row.revision;
    if (number < 1 || number > row.revision) throw new DomainError('NOT_FOUND');
    const snapshot = await this.statements.content(id, number);
    return { row, revision: number, snapshot };
  }

  /**
   * Строки ведомости: сотрудник с разворотом по ролям и проектам (дни, доли, условия,
   * бонусы, поправки). Фильтры меняют отображение; сумма по отбору подписана отдельно.
   */
  async rows(
    access: AccessContext,
    id: string,
    filter: StatementRowsFilter,
    page: PageRequest,
  ) {
    const { row, revision, snapshot } = await this.version(
      access,
      id,
      filter.revision,
    );
    const month = firstDayOfMonth(day(row.month));
    const matched = this.visible(access, row.directionId, snapshot.employees)
      .filter((e) => !filter.employeeId || e.employeeId === filter.employeeId)
      .filter(
        (e) =>
          (!filter.projectId && !filter.projectRoleId) ||
          e.items.some(
            (i) =>
              (!filter.projectId || i.projectId === filter.projectId) &&
              (!filter.projectRoleId ||
                i.projectRoleId === filter.projectRoleId),
          ),
      )
      .filter(
        (e) =>
          !filter.issueCode ||
          e.issueCodes.includes(filter.issueCode) ||
          e.items.some((i) =>
            i.issueCodes.includes(filter.issueCode as string),
          ),
      );
    const selected = toTenge(
      matched.reduce((s, e) => s.plus(e.preliminary), new MoneyDecimal(0)),
    );
    const { skip, take } = pageWindow(page);
    const window = matched.slice(skip, skip + take);
    return {
      revision,
      // Сумма к выплате по отбору — не итог всей ведомости
      selectedPreliminary: selected,
      ...toPage(
        window.map((e) => presentRow(e, month)),
        matched.length,
        page,
      ),
    };
  }

  /** Изменения версии относительно предыдущей: по сотруднику и общему итогу. */
  async changes(access: AccessContext, id: string, revision?: number) {
    const {
      row,
      revision: number,
      snapshot,
    } = await this.version(access, id, revision);
    if (!access.allows(P.ACCRUAL_BASIS_READ, row.directionId, {}))
      throw new DomainError('FORBIDDEN');
    if (number === 1)
      return {
        revision: number,
        previousRevision: null,
        rows: [],
        totalBefore: null,
        totalAfter: snapshotTotals(snapshot).preliminary,
        delta: null,
        reasons: [],
      };
    const [previous, reasons] = await Promise.all([
      this.statements.content(id, number - 1),
      this.reasons(id, number),
    ]);
    return {
      revision: number,
      previousRevision: number - 1,
      ...diffSnapshots(previous, snapshot),
      reasons,
    };
  }

  /** Правки между двумя версиями: что изменили, где и кто (журнал задания на обновление). */
  private async reasons(statementId: string, revision: number) {
    const db = this.txHost.tx;
    const versions = await db.adwavePayrollStatementVersion.findMany({
      where: { statementId, revision: { in: [revision - 1, revision] } },
      select: {
        createdAt: true,
        run: { select: { createdAt: true, directionId: true, month: true } },
      },
      orderBy: { revision: 'asc' },
    });
    const [from, to] = versions;
    if (!from || !to) return [];
    const rows = await db.adwavePayrollChange.findMany({
      where: {
        refresh: { directionId: to.run.directionId, month: to.run.month },
        run: {
          createdAt: { gt: from.run.createdAt, lte: to.run.createdAt },
        },
      },
      include: {
        project: { select: { name: true } },
        actor: { select: { fullName: true } },
      },
      orderBy: { revision: 'asc' },
      take: 100,
    });
    return rows.map((r) => ({
      sourceType: r.sourceType,
      projectId: r.projectId,
      projectName: r.project?.name ?? null,
      actorName: r.actor?.fullName ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /** Данные для выгрузки: вся версия без фильтров; право выгрузки проверяется отдельно. */
  async exportData(access: AccessContext, id: string, revision?: number) {
    const {
      row,
      revision: number,
      snapshot,
    } = await this.version(access, id, revision);
    if (
      !access.allows(P.ACCRUAL_EXPORT, row.directionId, {}) ||
      !access.allows(P.ACCRUAL_BASIS_READ, row.directionId, {})
    )
      throw new DomainError('FORBIDDEN');
    const carryovers =
      row.status === 'CLOSED'
        ? await this.txHost.tx.adwavePayrollCarryover.findMany({
            where: { statementId: id },
            orderBy: [{ targetMonth: 'asc' }, { employeeId: 'asc' }],
          })
        : null;
    // Последняя версия закрытой ведомости — итоговая; более ранние — предварительные
    const final = row.status === 'CLOSED' && number === row.revision;
    return { snapshot, revision: number, final, carryovers };
  }
}

/** Строка сотрудника для экрана: суммы до тенге, разворот по ролям и проектам. */
export function presentRow(e: SnapshotEmployee, month: BusinessDate) {
  const roles = new Map<string, SnapshotEmployee['items'][number][]>();
  for (const i of e.items)
    roles.set(i.projectRoleId, [...(roles.get(i.projectRoleId) ?? []), i]);
  return {
    employeeId: e.employeeId,
    employeeName: e.employeeName,
    newParts: toTenge(e.newParts),
    incoming: toTenge(e.incoming),
    salary: toTenge(e.salary),
    salaryProjectCount: e.salaryProjectCount,
    penalties: toTenge(e.penalties),
    adjustments: toTenge(e.adjustments),
    monthTotal: toTenge(e.monthTotal),
    preliminary: toTenge(e.preliminary),
    future: toTenge(
      e.future.reduce((s, f) => s.plus(f.amount), new MoneyDecimal(0)),
    ),
    complete: e.complete,
    issueCodes: [
      ...new Set([...e.issueCodes, ...e.items.flatMap((i) => i.issueCodes)]),
    ],
    roles: [...roles.values()].map((items) => ({
      projectRoleId: items[0]?.projectRoleId ?? '',
      roleCode: items[0]?.roleCode ?? '',
      roleName: items[0]?.roleName ?? '',
      projects: items.map((i) => ({
        projectId: i.projectId,
        projectName: i.projectName,
        periodId: i.periodId,
        periodStartsOn: i.periodStartsOn,
        periodEndsOn: i.periodEndsOn,
        fullAmount: toTenge(i.fullAmount),
        rateGrade: i.rateGrade,
        sharePercent: i.sharePercent,
        components: i.components.map((c) => ({
          code: c.code,
          amount: c.amount === null ? null : toTenge(c.amount),
          zeroReason: c.zeroReason ?? null,
        })),
        issueCodes: i.issueCodes,
        parts: i.parts.map((p) => ({
          month: p.month,
          from: p.from,
          to: p.to,
          days: p.days,
          periodDays: p.periodDays,
          sharePercent: p.sharePercent,
          amount: toTenge(p.amount),
          current: p.month === month,
          carried: p.carried ?? false,
        })),
      })),
    })),
    adjustmentRows: e.adjustmentRows.map((a) => ({
      id: a.id,
      kind: a.kind,
      amount: a.amount,
      reason: a.reason,
      targetMonth: a.targetMonth,
      sourceStatementId: a.sourceStatementId,
    })),
  };
}

export type { StatementSnapshot };
