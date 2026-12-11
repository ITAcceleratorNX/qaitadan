import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import { pageWindow, toPage } from '../../../platform/http/page';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  FinanceQuery,
  type AccrualFilter,
  type AccrualSummaryFilter,
  type AccrualSummaryRow,
  type FinanceFilter,
  type ParametersFilter,
} from '../application/finance-query';
import {
  PARAMETER_INCLUDE,
  presentParameters,
} from '../application/financial-parameters-view';
import { presentAccrual } from './finance-mapping';
import { presentPeriod } from './accrual-period-store';
import type { PageRequest } from '../../../platform/http/page';
import type { AccrualPeriodView } from '../application/finance-query';
const scopedAccruals = (access: AccessContext) =>
  scopeWhere<Prisma.AccrualWhereInput>(access, P.ACCRUAL_READ, {
    direction: (ids) => ({ project: { directionId: { in: ids } } }),
    scopes: {
      SELF: (ctx) => (ctx.employeeId ? { employeeId: ctx.employeeId } : null),
    },
  });
const INCLUDE = {
  project: { select: { directionId: true, name: true } },
  employee: { select: { fullName: true } },
} as const;
const HISTORY_LIMIT = 50;
const kzt = (value: Prisma.Decimal | null) =>
  (value ?? new Prisma.Decimal(0)).toFixed(2);
/** Область доступа и фильтры реестра одним условием: страница и итог считают одно и то же. */
const accrualWhere = (
  access: AccessContext,
  filter: AccrualFilter,
): Prisma.AccrualWhereInput => ({
  AND: [
    scopedAccruals(access),
    {
      employeeId: filter.employeeId,
      projectId: filter.projectId,
      projectPeriodId: filter.projectPeriodId,
      status: filter.status,
      kind: filter.kind,
      accrualMonth: filter.accrualMonth
        ? businessDateToUtc(filter.accrualMonth)
        : undefined,
      project: filter.directionId
        ? { directionId: filter.directionId }
        : undefined,
    },
  ],
});
@Injectable()
export class PrismaFinanceQuery extends FinanceQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  async accruals(access: AccessContext, filter: FinanceFilter) {
    const where = accrualWhere(access, filter);
    const [rows, total] = await Promise.all([
      this.txHost.tx.accrual.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ accrualMonth: 'desc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      this.txHost.tx.accrual.count({ where }),
    ]);
    return toPage(
      rows.map((row) => presentAccrual(access, row)),
      total,
      filter,
    );
  }
  async accrualTotals(access: AccessContext, filter: AccrualFilter) {
    const groups = await this.txHost.tx.accrual.groupBy({
      by: ['status'],
      where: accrualWhere(access, filter),
      _count: { _all: true },
      _sum: { amountKzt: true },
      orderBy: { status: 'asc' },
    });
    return {
      count: groups.reduce((sum, group) => sum + group._count._all, 0),
      byStatus: groups.map((group) => ({
        status: group.status,
        count: group._count._all,
        amountKzt: kzt(group._sum.amountKzt),
      })),
    };
  }
  async accrual(access: AccessContext, id: string) {
    const row = await this.txHost.tx.accrual.findFirst({
      where: { AND: [{ id }, scopedAccruals(access)] },
      include: INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    const view = presentAccrual(access, row);
    const adjustments = await this.txHost.tx.accrual.findMany({
      where: { AND: [{ adjustsAccrualId: id }, scopedAccruals(access)] },
      include: INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    const adjustedAmount =
      row.amount === null
        ? null
        : adjustments
            .filter((line) => line.status !== 'CANCELLED')
            .reduce(
              (sum, line) => sum.plus(line.amount ?? 0),
              new Prisma.Decimal(row.amount),
            )
            .toFixed(2);
    const detail = {
      ...view,
      adjustments: adjustments.map((line) => presentAccrual(access, line)),
      adjustedAmount,
    };
    // Основание, расчёт и журнал — с теми же правами, что основание строки (ADR-29 D8)
    if (view.basis === undefined) return detail;
    const history = await this.txHost.tx.auditLog.findMany({
      where: { entityType: 'Accrual', entityId: id },
      orderBy: { id: 'desc' },
      take: HISTORY_LIMIT,
    });
    return {
      ...detail,
      calculation: {
        assignmentId: row.assignmentId,
        quantity: row.quantity?.toString() ?? null,
        unitRate: row.unitRate?.toFixed(2) ?? null,
        factor: row.factor?.toString() ?? null,
        workingDays: row.workingDays,
        monthWorkingDays: row.monthWorkingDays,
        breakdown: row.breakdown,
        formulaVersion: row.formulaVersion,
        comment: row.comment,
        basisConfirmedById: row.basisConfirmedById,
        basisConfirmedAt: row.basisConfirmedAt,
        approvedById: row.approvedById,
        approvedAt: row.approvedAt,
      },
      history: history.map((entry) => ({
        id: entry.id.toString(),
        occurredAt: entry.occurredAt,
        action: entry.action,
        actorUserId: entry.actorUserId,
        reason: entry.reason,
        changes: entry.changes,
      })),
    };
  }
  /**
   * Сводка в области `accrual.read`. Направление — поле проекта, groupBy по нему Prisma не
   * умеет: группы по проекту сворачиваются в направления здесь (данных мало, ADR-29 D7).
   */
  async accrualSummary(access: AccessContext, filter: AccrualSummaryFilter) {
    const groups = await this.txHost.tx.accrual.groupBy({
      by: ['accrualMonth', 'projectId', 'kind', 'status'],
      where: {
        AND: [
          scopedAccruals(access),
          {
            accrualMonth: {
              gte: filter.monthFrom
                ? businessDateToUtc(filter.monthFrom)
                : undefined,
              lte: filter.monthTo
                ? businessDateToUtc(filter.monthTo)
                : undefined,
            },
          },
        ],
      },
      _count: { _all: true },
      _sum: { amountKzt: true },
    });
    const projects = await this.txHost.tx.project.findMany({
      where: {
        id: {
          in: groups.flatMap((group) =>
            group.projectId ? [group.projectId] : [],
          ),
        },
      },
      select: { id: true, directionId: true },
    });
    const direction = new Map(projects.map((row) => [row.id, row.directionId]));
    const rows = new Map<string, AccrualSummaryRow>();
    for (const group of groups) {
      const directionId = group.projectId
        ? (direction.get(group.projectId) ?? null)
        : null;
      const accrualMonth = utcToBusinessDate(group.accrualMonth);
      const key = [accrualMonth, directionId, group.kind, group.status].join(
        ':',
      );
      const before = rows.get(key);
      rows.set(key, {
        accrualMonth,
        directionId,
        kind: group.kind,
        status: group.status,
        count: (before?.count ?? 0) + group._count._all,
        amountKzt: new Prisma.Decimal(before?.amountKzt ?? 0)
          .plus(group._sum.amountKzt ?? 0)
          .toFixed(2),
      });
    }
    const sorted = [...rows.values()].sort(
      (a, b) =>
        b.accrualMonth.localeCompare(a.accrualMonth) ||
        (a.directionId ?? '').localeCompare(b.directionId ?? '') ||
        a.kind.localeCompare(b.kind) ||
        a.status.localeCompare(b.status),
    );
    const { skip, take } = pageWindow(filter);
    return toPage(sorted.slice(skip, skip + take), sorted.length, filter);
  }
  async employeeAccruals(
    access: AccessContext,
    employeeId: string,
    filter: PageRequest,
  ) {
    const where = accrualWhere(access, { employeeId });
    const by = ['accrualMonth', 'projectId', 'kind', 'status'] as const;
    const [groups, all] = await Promise.all([
      this.txHost.tx.accrual.groupBy({
        by: [...by],
        where,
        _count: { _all: true },
        _sum: { amountKzt: true },
        orderBy: [
          { accrualMonth: 'desc' },
          { projectId: 'asc' },
          { kind: 'asc' },
          { status: 'asc' },
        ],
        ...pageWindow(filter),
      }),
      this.txHost.tx.accrual.groupBy({ by: [...by], where }),
    ]);
    const projectIds = [
      ...new Set(groups.flatMap((group) => group.projectId ?? [])),
    ];
    const projects = await this.txHost.tx.project.findMany({
      where: { id: { in: projectIds } },
      select: { id: true, name: true },
    });
    const names = new Map(projects.map((row) => [row.id, row.name]));
    return toPage(
      groups.map((group) => ({
        accrualMonth: utcToBusinessDate(group.accrualMonth),
        projectId: group.projectId,
        projectName: group.projectId
          ? (names.get(group.projectId) ?? null)
          : null,
        kind: group.kind,
        status: group.status,
        count: group._count._all,
        amountKzt: kzt(group._sum.amountKzt),
      })),
      all.length,
      filter,
    );
  }
  async periods(access: AccessContext, filter: PageRequest) {
    const [rows, total] = await Promise.all([
      this.txHost.tx.accrualPeriod.findMany({
        orderBy: { month: 'desc' },
        ...pageWindow(filter),
      }),
      this.txHost.tx.accrualPeriod.count(),
    ]);
    return toPage(
      await Promise.all(rows.map((row) => this.periodTotals(access, row))),
      total,
      filter,
    );
  }
  async period(access: AccessContext, month: string) {
    const row = await this.txHost.tx.accrualPeriod.findUnique({
      where: { month: businessDateToUtc(month) },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return this.periodTotals(access, row);
  }
  /** Итоги считаются тем же условием области, что и реестр (ADR-29 D8). */
  private async periodTotals(
    access: AccessContext,
    row: Prisma.AccrualPeriodGetPayload<object>,
  ): Promise<AccrualPeriodView> {
    const where = {
      AND: [scopedAccruals(access), { accrualMonth: row.month }],
    };
    const [lines, blockers] = await Promise.all([
      this.txHost.tx.accrual.groupBy({
        by: ['kind', 'status'],
        where,
        _count: { _all: true },
        _sum: { amountKzt: true },
        orderBy: [{ kind: 'asc' }, { status: 'asc' }],
      }),
      this.txHost.tx.accrual.groupBy({
        by: ['blockerCode'],
        where: { AND: [where, { status: 'NEEDS_REVIEW' }] },
        _count: { _all: true },
        orderBy: { blockerCode: 'asc' },
      }),
    ]);
    return {
      ...presentPeriod(row),
      lines: lines.map((line) => ({
        kind: line.kind,
        status: line.status,
        count: line._count._all,
        amountKzt: kzt(line._sum.amountKzt),
      })),
      blockers: blockers.flatMap((line) =>
        line.blockerCode
          ? [{ code: line.blockerCode, count: line._count._all }]
          : [],
      ),
    };
  }
  async parameters(access: AccessContext, filter: ParametersFilter) {
    const canManage = access.can(P.FINANCE_PARAMETERS_WRITE);
    const asOf = filter.asOf ? businessDateToUtc(filter.asOf) : undefined;
    const where = {
      AND: [
        scopeWhere(access, P.FINANCE_PARAMETERS_READ, {
          direction: (ids) => ({ directionId: { in: ids } }),
          scopes: {},
        }),
        {
          directionId: null,
          status: filter.asOf
            ? { not: 'DRAFT' as const }
            : canManage
              ? filter.status
              : filter.status && filter.status !== 'DRAFT'
                ? filter.status
                : { not: 'DRAFT' as const },
          effectiveFrom: asOf ? { lte: asOf } : undefined,
          OR: asOf
            ? [{ effectiveTo: null }, { effectiveTo: { gte: asOf } }]
            : undefined,
        },
      ],
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.financialParameterSet.findMany({
        where,
        include: PARAMETER_INCLUDE,
        orderBy: [{ effectiveFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      this.txHost.tx.financialParameterSet.count({ where }),
    ]);
    return toPage(rows.map(presentParameters), total, filter);
  }

  async parameter(access: AccessContext, id: string) {
    const row = await this.txHost.tx.financialParameterSet.findFirst({
      where: {
        id,
        directionId: null,
        ...(access.can(P.FINANCE_PARAMETERS_WRITE)
          ? {}
          : { status: { not: 'DRAFT' as const } }),
      },
      include: PARAMETER_INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return presentParameters(row);
  }

  async parameterHistory(access: AccessContext, id: string) {
    const rows = await this.txHost.tx.financialParameterSet.findMany({
      where: {
        directionId: null,
        ...(access.can(P.FINANCE_PARAMETERS_WRITE)
          ? {}
          : { status: { not: 'DRAFT' } }),
      },
      include: PARAMETER_INCLUDE,
      orderBy: [{ versionNo: 'desc' }],
    });
    if (rows.length === 0) throw new DomainError('NOT_FOUND');
    const selected = rows.find((row) => row.id === id);
    if (!selected) throw new DomainError('NOT_FOUND');
    return rows.map(presentParameters);
  }

  async parameterOnDate(access: AccessContext, date: string) {
    const at = businessDateToUtc(date);
    const row = await this.txHost.tx.financialParameterSet.findFirst({
      where: {
        directionId: null,
        status: { not: 'DRAFT' as const },
        effectiveFrom: { lte: at },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: at } }],
      },
      include: PARAMETER_INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return presentParameters(row);
  }
}
