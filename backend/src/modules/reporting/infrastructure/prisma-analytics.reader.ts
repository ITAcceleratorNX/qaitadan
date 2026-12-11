import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
  projectsInScope,
} from '../../../access/policy';
import {
  addDays,
  businessDateToUtc,
  businessDayStart,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { ENUM_LABELS } from '../../directory';
import { contractsInScope } from '../../documents';
import { accrualsInScope } from '../../finance';
import { dealsInScope } from '../../sales';
import {
  AnalyticsReader,
  type AnalyticsQuery,
  type Counted,
  type ProjectRow,
} from '../application/analytics.reader';

const OPEN_PROJECT = [
  'TEAM_FORMING',
  'PREPARATION',
  'ACTIVE',
  'ON_HOLD',
] as const;
/** Строк в таблицах обзора: детали — в карточках модулей. */
const ROWS = 200;
const ZERO = new Prisma.Decimal(0);

@Injectable()
export class PrismaAnalyticsReader extends AnalyticsReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  private get db() {
    return this.txHost.tx;
  }

  async sales(access: AccessContext, q: AnalyticsQuery) {
    const deal: Prisma.DealWhereInput = {
      AND: [
        dealsInScope(access, P.DEAL_READ),
        q.directionId ? { directionId: q.directionId } : {},
        q.responsibleUserId ? { responsibleUserId: q.responsibleUserId } : {},
      ],
    };
    const range = instantRange(q);
    const [newDeals, stages, lost, contracts] = await Promise.all([
      this.db.deal.count({ where: { AND: [deal, { createdAt: range }] } }),
      // Текущие стадии открытых сделок на дату запроса
      this.db.deal.groupBy({
        by: ['stage'],
        where: { AND: [deal, { status: 'OPEN' }] },
        _count: { _all: true },
      }),
      this.db.deal.groupBy({
        by: ['lostReasonId'],
        where: { AND: [deal, { status: 'LOST', lostAt: range }] },
        _count: { _all: true },
      }),
      this.signedContracts(access, deal, q),
    ]);
    const reasons = await this.db.dealLossReason.findMany({
      where: { id: { in: lost.flatMap((r) => r.lostReasonId ?? []) } },
      select: { id: true, name: true },
    });
    const stageLabels: Record<string, string> = ENUM_LABELS.dealStage;
    return {
      newDeals,
      byStage: stages
        .map((s) => ({
          key: s.stage,
          name: stageLabels[s.stage] ?? s.stage,
          count: s._count._all,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      lostDeals: lost.reduce((n, r) => n + r._count._all, 0),
      lostReasons: named(
        lost.map((r) => [r.lostReasonId, r._count._all]),
        reasons,
      ),
      signedContracts: contracts,
    };
  }

  /** Подписанные договоры по дате подписания: уникальные договоры, не версии. */
  private async signedContracts(
    access: AccessContext,
    deal: Prisma.DealWhereInput,
    q: AnalyticsQuery,
  ) {
    if (!access.can(P.CONTRACT_READ)) return null;
    const rows = await this.db.contract.findMany({
      where: {
        AND: [
          contractsInScope(access, P.CONTRACT_READ),
          { deal },
          {
            status: { in: ['SIGNED', 'COMPLETED', 'TERMINATED'] },
            signedOn: dateRange(q),
          },
        ],
      },
      select: {
        currentVersion: {
          select: { amount: true, currency: true, fxRate: true },
        },
      },
    });
    let total = ZERO;
    let withoutRate = 0;
    for (const row of rows) {
      const kzt = toKzt(row.currentVersion);
      if (kzt === null) withoutRate += 1;
      else total = total.add(kzt);
    }
    return {
      count: rows.length,
      amountKzt: withoutRate > 0 ? null : total.toFixed(2),
      withoutRate,
    };
  }

  async projects(access: AccessContext, q: AnalyticsQuery) {
    const today = businessDateToUtc(q.today);
    const rows = await this.db.project.findMany({
      where: this.projectWhere(access, P.PROJECT_READ, q, true),
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: ROWS,
      select: {
        id: true,
        name: true,
        status: true,
        directionId: true,
        direction: { select: { name: true } },
        responsible: { select: { fullName: true } },
        deal: { select: { responsibleUserId: true } },
        assignments: {
          where: activeOn(today),
          select: { employeeId: true },
        },
        periods: {
          where: { startsOn: { lte: today } },
          orderBy: { startsOn: 'desc' },
          take: 1,
          select: {
            prolongationDueOn: true,
            contractVersion: {
              select: { amount: true, currency: true, fxRate: true },
            },
          },
        },
      },
    });
    return rows.map((p): ProjectRow => {
      const period = p.periods[0];
      const member =
        !!access.employeeId &&
        p.assignments.some((a) => a.employeeId === access.employeeId);
      const amount = access.allows(P.CONTRACT_READ, p.directionId, {
        ASSIGNED: member,
        RESPONSIBLE: p.deal.responsibleUserId === access.userId,
      });
      return {
        projectId: p.id,
        name: p.name,
        status: p.status,
        directionId: p.directionId,
        directionName: p.direction.name,
        responsibleName: p.responsible?.fullName ?? null,
        teamSize: new Set(p.assignments.map((a) => a.employeeId)).size,
        prolongationDueOn: period
          ? utcToBusinessDate(period.prolongationDueOn)
          : null,
        ...(amount
          ? {
              amountKzt: period?.contractVersion
                ? (toKzt(period.contractVersion)?.toFixed(2) ?? null)
                : null,
            }
          : {}),
      };
    });
  }

  async team(access: AccessContext, q: AnalyticsQuery) {
    const today = businessDateToUtc(q.today);
    const project = this.projectWhere(access, P.PROJECT_SCOPE_READ, q, true);
    const [assignments, items] = await Promise.all([
      this.db.projectAssignment.findMany({
        where: { AND: [activeOn(today), { project }] },
        select: {
          projectId: true,
          employee: { select: { id: true, fullName: true } },
        },
      }),
      this.db.projectScopeItem.findMany({
        where: {
          workUnitId: { not: null },
          project,
          period: {
            startsOn: { lte: businessDateToUtc(q.to) },
            endsOn: { gte: businessDateToUtc(q.from) },
          },
        },
        orderBy: [
          { projectId: 'asc' },
          { projectPeriodId: 'asc' },
          { id: 'asc' },
        ],
        take: ROWS,
        select: {
          id: true,
          nameSnapshot: true,
          plannedVolume: true,
          project: { select: { id: true, name: true } },
          period: { select: { id: true, startsOn: true, endsOn: true } },
          workUnit: { select: { name: true } },
          assignments: { select: { plannedVolume: true } },
        },
      }),
    ]);
    const accepted = await this.db.taskAcceptance.groupBy({
      by: ['scopeItemId'],
      where: { scopeItemId: { in: items.map((i) => i.id) } },
      _sum: { acceptedVolume: true },
    });
    const acceptedBy = new Map(
      accepted.map((a) => [a.scopeItemId, a._sum.acceptedVolume ?? ZERO]),
    );
    const employees = new Map<
      string,
      { fullName: string; projects: Set<string> }
    >();
    for (const a of assignments) {
      const entry = employees.get(a.employee.id) ?? {
        fullName: a.employee.fullName,
        projects: new Set<string>(),
      };
      if (a.projectId) entry.projects.add(a.projectId);
      employees.set(a.employee.id, entry);
    }
    return {
      activeAssignments: assignments.length,
      employees: [...employees]
        .map(([employeeId, e]) => ({
          employeeId,
          fullName: e.fullName,
          projects: e.projects.size,
        }))
        .sort(
          (a, b) =>
            b.projects - a.projects || a.fullName.localeCompare(b.fullName),
        ),
      planFact: items.map((i) => {
        const personal = i.assignments.filter((a) => a.plannedVolume !== null);
        return {
          projectId: i.project.id,
          projectName: i.project.name,
          periodId: i.period.id,
          periodStartsOn: utcToBusinessDate(i.period.startsOn),
          periodEndsOn: utcToBusinessDate(i.period.endsOn),
          item: i.nameSnapshot,
          workUnitName: i.workUnit?.name ?? '',
          planned: i.plannedVolume?.toString() ?? null,
          personalPlan:
            personal.length > 0
              ? personal
                  .reduce((s, a) => s.add(a.plannedVolume ?? ZERO), ZERO)
                  .toString()
              : null,
          accepted: (acceptedBy.get(i.id) ?? ZERO).toString(),
        };
      }),
    };
  }

  async finance(access: AccessContext, q: AnalyticsQuery) {
    const [accruals, economics] = await Promise.all([
      access.can(P.ACCRUAL_READ) ? this.accruals(access, q) : null,
      access.can(P.PROJECT_FINANCE_READ) ? this.economics(access, q) : null,
    ]);
    return { accruals, economics };
  }

  /**
   * Подтверждённые (APPROVED) и предварительные (DRAFT) — раздельно; отменённые не в сумме.
   * Строки «Требует уточнения» суммы не имеют и входят только в количество (ADR-29).
   */
  private async accruals(access: AccessContext, q: AnalyticsQuery) {
    const projectFilter: Prisma.AccrualWhereInput[] = [
      ...(q.directionId ? [{ project: { directionId: q.directionId } }] : []),
      ...(q.responsibleUserId
        ? [{ project: { responsibleUserId: q.responsibleUserId } }]
        : []),
    ];
    const rows = await this.db.accrual.groupBy({
      by: ['status'],
      where: {
        AND: [
          accrualsInScope(access),
          { status: { not: 'CANCELLED' }, accrualMonth: monthRange(q) },
          ...projectFilter,
        ],
      },
      _sum: { amountKzt: true },
      _count: { _all: true },
    });
    const sum = (statuses: string[]) =>
      rows
        .filter((r) => statuses.includes(r.status))
        .reduce((s, r) => s.add(r._sum.amountKzt ?? ZERO), ZERO)
        .toFixed(2);
    return {
      confirmedKzt: sum(['APPROVED']),
      preliminaryKzt: sum(['DRAFT']),
      count: rows.reduce((n, r) => n + r._count._all, 0),
    };
  }

  /** Плановая экономика периодов из финансового модуля: последний расчёт периода, без пересчёта. */
  private async economics(access: AccessContext, q: AnalyticsQuery) {
    const periods = await this.db.projectPeriod.findMany({
      where: {
        project: this.projectWhere(access, P.PROJECT_FINANCE_READ, q, false),
        startsOn: { lte: businessDateToUtc(q.to) },
        endsOn: { gte: businessDateToUtc(q.from) },
      },
      select: {
        economicsCalculations: {
          orderBy: { calculatedAt: 'desc' },
          take: 1,
          select: { plannedRevenue: true, fotTotal: true, margin: true },
        },
      },
    });
    let revenue = ZERO;
    let cost = ZERO;
    let margin = ZERO;
    let calculated = 0;
    for (const period of periods) {
      const calc = period.economicsCalculations[0];
      if (!calc) continue;
      calculated += 1;
      revenue = revenue.add(calc.plannedRevenue);
      cost = cost.add(calc.fotTotal);
      margin = margin.add(calc.margin);
    }
    return {
      periods: periods.length,
      calculated,
      plannedRevenue: revenue.toFixed(2),
      costTotal: cost.toFixed(2),
      margin: margin.toFixed(2),
    };
  }

  async prolongation(access: AccessContext, q: AnalyticsQuery) {
    const project = this.projectWhere(access, P.PROLONGATION_READ, q, false);
    const today = businessDateToUtc(q.today);
    const decidedAt = instantRange(q);
    const upcomingFrom = q.from > q.today ? q.from : q.today;
    const [upcoming, overdue, decided, reasons] = await Promise.all([
      upcomingFrom > q.to
        ? 0
        : this.db.projectPeriod.count({
            where: {
              project: {
                AND: [project, { status: { in: [...OPEN_PROJECT] } }],
              },
              prolongationResult: 'PENDING',
              prolongationDueOn: {
                gte: businessDateToUtc(upcomingFrom),
                lte: businessDateToUtc(q.to),
              },
            },
          }),
      // Просрочка — снимок на дату запроса: дата прошла, итога нет, проект не закрыт
      this.db.projectPeriod.count({
        where: {
          project: { AND: [project, { status: { in: [...OPEN_PROJECT] } }] },
          prolongationResult: 'PENDING',
          prolongationDueOn: { lt: today },
        },
      }),
      this.db.projectPeriod.groupBy({
        by: ['prolongationResult'],
        where: {
          project,
          prolongationResult: { in: ['EXTENDED', 'NOT_EXTENDED'] },
          decidedAt,
        },
        _count: { _all: true },
      }),
      this.db.projectPeriod.groupBy({
        by: ['refusalReasonId'],
        where: { project, prolongationResult: 'NOT_EXTENDED', decidedAt },
        _count: { _all: true },
      }),
    ]);
    const names = await this.db.prolongationRefusalReason.findMany({
      where: { id: { in: reasons.flatMap((r) => r.refusalReasonId ?? []) } },
      select: { id: true, name: true },
    });
    const count = (result: string) =>
      decided.find((d) => d.prolongationResult === result)?._count._all ?? 0;
    return {
      upcoming,
      overdue,
      extended: count('EXTENDED'),
      notExtended: count('NOT_EXTENDED'),
      reasons: named(
        reasons.map((r) => [r.refusalReasonId, r._count._all]),
        names,
      ),
    };
  }

  /** Проекты в области права, затем фильтры обзора (§5.1). */
  private projectWhere(
    access: AccessContext,
    permission: Permission,
    q: AnalyticsQuery,
    openOnly: boolean,
  ): Prisma.ProjectWhereInput {
    return {
      AND: [
        projectsInScope(access, permission),
        q.directionId ? { directionId: q.directionId } : {},
        q.responsibleUserId ? { responsibleUserId: q.responsibleUserId } : {},
        openOnly ? { status: { in: [...OPEN_PROJECT] } } : {},
      ],
    };
  }
}

function activeOn(date: Date): Prisma.ProjectAssignmentWhereInput {
  return {
    projectId: { not: null },
    stage: 'CONFIRMED',
    validFrom: { lte: date },
    OR: [{ validTo: null }, { validTo: { gt: date } }],
  };
}

/** Моменты интервала: с начала дня from до конца дня to в Asia/Almaty. */
function instantRange(q: AnalyticsQuery) {
  return {
    gte: businessDayStart(q.from),
    lt: businessDayStart(addDays(q.to, 1)),
  };
}
function dateRange(q: AnalyticsQuery) {
  return { gte: businessDateToUtc(q.from), lte: businessDateToUtc(q.to) };
}
/** Месяцы начислений, пересекающие интервал. */
function monthRange(q: AnalyticsQuery) {
  return {
    gte: businessDateToUtc(`${q.from.slice(0, 7)}-01`),
    lte: businessDateToUtc(q.to),
  };
}

function toKzt(
  version: {
    amount: Prisma.Decimal;
    currency: string;
    fxRate: Prisma.Decimal | null;
  } | null,
) {
  if (!version) return null;
  if (version.currency === 'KZT') return version.amount;
  return version.fxRate ? version.amount.mul(version.fxRate) : null;
}

function named(
  counts: [string | null, number][],
  names: { id: string; name: string }[],
): Counted[] {
  const byId = new Map(names.map((n) => [n.id, n.name]));
  return counts
    .map(([id, count]) => ({
      key: id ?? 'NONE',
      name: id ? (byId.get(id) ?? '—') : 'Без причины',
      count,
    }))
    .sort((a, b) => b.count - a.count);
}
