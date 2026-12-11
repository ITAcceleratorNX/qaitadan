import { Injectable } from '@nestjs/common';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { toBusinessDate } from '../../../platform/time/business-date';
import { percent, prolongationRate, remaining } from './analytics-rates';
import {
  type AnalyticsFilter,
  type AnalyticsQuery,
  AnalyticsReader,
} from './analytics.reader';

/**
 * Состояние блока (§5.1): OK — данные посчитаны (в том числе нули), NO_ACCESS — у роли нет
 * права на источник, NO_DATA — источник есть, но записей в области нет.
 * «Не рассчитано» — null у отдельного показателя: основания неполные.
 */
export type BlockState = 'OK' | 'NO_DATA' | 'NO_ACCESS';

/** Предел периода обзора: агрегаты считаются по запросу, без предрасчёта. */
const MAX_RANGE_DAYS = 366;

/**
 * Управленческий обзор для главной (ТЗ «Пролонгация и аналитика» §5). Каждый блок
 * считается, только если у пользователя есть право на его источник, и в области этого
 * права: обзор не расширяет доступ (§6.3).
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly reader: AnalyticsReader,
    private readonly clock: Clock,
  ) {}

  async overview(access: AccessContext, filter: AnalyticsFilter) {
    const today = toBusinessDate(this.clock.now());
    const q: AnalyticsQuery = {
      ...filter,
      from: filter.from ?? `${today.slice(0, 7)}-01`,
      to: filter.to ?? today,
      today,
    };
    if (q.from > q.to || days(q.from, q.to) > MAX_RANGE_DAYS)
      throw new DomainError('ANALYTICS_RANGE_INVALID');
    const [sales, projects, team, finance, prolongation] = await Promise.all([
      this.block(access, P.DEAL_READ, () => this.sales(access, q)),
      this.block(access, P.PROJECT_READ, () => this.projects(access, q)),
      this.block(access, P.PROJECT_SCOPE_READ, () => this.team(access, q)),
      this.finance(access, q),
      this.block(access, P.PROLONGATION_READ, () =>
        this.prolongation(access, q),
      ),
    ]);
    return {
      from: q.from,
      to: q.to,
      asOf: q.today,
      sales,
      projects,
      team,
      finance,
      prolongation,
    };
  }

  private async block<T extends { empty: boolean }>(
    access: AccessContext,
    permission: Permission,
    load: () => Promise<T>,
  ) {
    if (!access.can(permission))
      return { state: 'NO_ACCESS' as BlockState, data: null };
    const { empty, ...data } = await load();
    return { state: (empty ? 'NO_DATA' : 'OK') as BlockState, data };
  }

  private async sales(access: AccessContext, q: AnalyticsQuery) {
    const facts = await this.reader.sales(access, q);
    const contracts = access.can(P.CONTRACT_READ)
      ? facts.signedContracts
      : null;
    return {
      ...facts,
      signedContracts: contracts,
      empty:
        facts.newDeals === 0 &&
        facts.byStage.length === 0 &&
        facts.lostDeals === 0 &&
        !contracts?.count,
    };
  }

  private async projects(access: AccessContext, q: AnalyticsQuery) {
    const rows = await this.reader.projects(access, q);
    const directions = new Map<string, { name: string; count: number }>();
    for (const row of rows) {
      const entry = directions.get(row.directionId) ?? {
        name: row.directionName,
        count: 0,
      };
      entry.count += 1;
      directions.set(row.directionId, entry);
    }
    return {
      active: rows.length,
      byDirection: [...directions].map(([key, v]) => ({ key, ...v })),
      items: rows,
      empty: rows.length === 0,
    };
  }

  private async team(access: AccessContext, q: AnalyticsQuery) {
    const facts = await this.reader.team(access, q);
    return {
      activeAssignments: facts.activeAssignments,
      employees: facts.employees,
      // Каждая строка — одна позиция, одна единица и один период: объёмы разных единиц не складываются
      planFact: facts.planFact.map((row) => ({
        ...row,
        remaining: remaining(row.planned, row.accepted),
        percent: percent(row.accepted, row.planned),
      })),
      empty: facts.activeAssignments === 0 && facts.planFact.length === 0,
    };
  }

  /** Финансы: начисления и маржа — разные права; блок закрыт, только если нет обоих. */
  private async finance(access: AccessContext, q: AnalyticsQuery) {
    const accruals = access.can(P.ACCRUAL_READ);
    const margin = access.can(P.PROJECT_FINANCE_READ);
    if (!accruals && !margin)
      return { state: 'NO_ACCESS' as BlockState, data: null };
    const facts = await this.reader.finance(access, q);
    const economics = margin ? facts.economics : null;
    const data = {
      accruals: accruals ? facts.accruals : null,
      economics: economics && {
        ...economics,
        // Взвешенная маржинальность — только по полностью рассчитанным периодам
        weightedMarginPct:
          economics.calculated > 0 && economics.calculated === economics.periods
            ? percent(economics.margin, economics.plannedRevenue)
            : null,
      },
    };
    const empty =
      (data.accruals?.count ?? 0) === 0 && (economics?.periods ?? 0) === 0;
    return { state: (empty ? 'NO_DATA' : 'OK') as BlockState, data };
  }

  private async prolongation(access: AccessContext, q: AnalyticsQuery) {
    const facts = await this.reader.prolongation(access, q);
    return {
      ...facts,
      ratePct: prolongationRate(facts.extended, facts.notExtended),
      empty:
        facts.upcoming + facts.overdue + facts.extended + facts.notExtended ===
        0,
    };
  }
}

function days(from: string, to: string) {
  return (
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
    86_400_000
  );
}
