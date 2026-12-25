import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../../platform/http/page';
import { BusinessCalendar } from '../../../../platform/time/business-calendar';
import type { BusinessDate } from '../../../../platform/time/business-date';
import {
  adwaveEntry,
  consolidatedComposition,
  consolidatedTotals,
  mergeEntries,
  metricParts,
  productionEntry,
  type ConsolidatedMetric,
  type ConsolidatedSort,
  type ReportDirection,
} from '../../domain/consolidated-report';
import {
  sortPeriods,
  type PeriodReportFilter,
} from '../../domain/period-report';
import { AdwaveProjectReport } from '../adwave-project-report';
import {
  assertVersion,
  reportOptions,
  reportRange,
} from '../adwave-report-meta';
import { ProductionReport } from '../production-report';
import { ProjectEconomicsSources } from '../project-economics.service';
import {
  assertComplete,
  consolidatedHead,
  sourceView,
} from './consolidated-meta';
import { adwaveCosts, productionCosts, type CostEntry } from './cost-entries';
import {
  economicsRight,
  REPORT_SNAPSHOT,
  ReportDirections,
} from './report-directions';

export interface ConsolidatedProjectsQuery extends PeriodReportFilter {
  /** Одно направление; по умолчанию — все доступные */
  readonly directionId?: string;
  /** Начало договорного периода, обе границы включительно; по умолчанию — текущий месяц */
  readonly from?: BusinessDate;
  readonly to?: BusinessDate;
}
export interface ConsolidatedProjectsOrder {
  readonly sort: ConsolidatedSort;
  readonly order: 'asc' | 'desc';
}
type Versioned = { readonly version: string };

/**
 * Сводная экономика двух направлений (ТЗ 4.1 §4). Собственной формулы нет: строки берутся из
 * отчётов 2.7 и 3.5, здесь они только объединяются по ID периода и складываются.
 */
@Injectable()
export class ConsolidatedProjects {
  constructor(
    private readonly directions: ReportDirections,
    private readonly adwave: AdwaveProjectReport,
    private readonly production: ProductionReport,
    private readonly periods: ProjectEconomicsSources,
    private readonly calendar: BusinessCalendar,
  ) {}

  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async summary(access: AccessContext, query: ConsolidatedProjectsQuery) {
    return (await this.load(access, query)).head;
  }

  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async rows(
    access: AccessContext,
    query: ConsolidatedProjectsQuery & ConsolidatedProjectsOrder & Versioned,
    page: PageRequest,
  ) {
    const { rows } = await this.current(access, query);
    const { skip, take } = pageWindow(page);
    return toPage(
      sortPeriods(rows, query.sort, query.order).slice(skip, skip + take),
      rows.length,
      page,
    );
  }

  /** Какие периоды вошли в показатель, какие исключены и почему. */
  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async metric(
    access: AccessContext,
    query: ConsolidatedProjectsQuery & Versioned,
    metric: ConsolidatedMetric,
  ) {
    const { head, rows, entries } = await this.current(access, query);
    const order = new Map(
      sortPeriods(rows, 'project', 'asc').map((r, index) => [r, index]),
    );
    const items = consolidatedComposition(entries, metric).sort(
      (a, b) => (order.get(a.row) ?? 0) - (order.get(b.row) ?? 0),
    );
    const included = items.filter((i) => i.included).length;
    return {
      metric,
      // Итог двух направлений есть только в сводке, где видны оба
      value: (head.total ?? head.directions[0])?.totals?.[metric].value ?? null,
      included,
      total: items.length,
      items: items.map(({ row, included: isIncluded, reasons }) => ({
        projectPeriodId: row.projectPeriodId,
        projectId: row.projectId,
        projectName: row.projectName,
        startsOn: row.startsOn,
        endsOn: row.endsOn,
        direction: row.direction,
        included: isIncluded,
        value: row.fact[metric],
        reasons,
      })),
    };
  }

  /** Состав суммы одного периода: статьи, а с правом на основания — и начисления. */
  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async basis(
    access: AccessContext,
    query: ConsolidatedProjectsQuery & Versioned,
    metric: ConsolidatedMetric,
    periodId: string,
  ) {
    const { entries, costs } = await this.current(access, query);
    const entry = entries.find((e) => e.row.projectPeriodId === periodId);
    if (!entry) throw new DomainError('NOT_FOUND');
    const { row, gaps } = entry;
    const detailed = access.allows(P.ACCRUAL_BASIS_READ, row.direction.id, {});
    const lines = detailed
      ? (costs.get(periodId) ?? []).filter(
          ({ article }) =>
            metric === 'cost' ||
            metric === 'margin' ||
            (metric === 'fot' && article === 'FOT') ||
            (metric === 'contractors' && article === 'CONTRACTORS'),
        )
      : [];
    const names = await this.names(lines);
    return {
      metric,
      projectPeriodId: row.projectPeriodId,
      projectId: row.projectId,
      projectName: row.projectName,
      direction: row.direction,
      value: row.fact[metric],
      plan: row.plan?.[metric] ?? null,
      deviation: row.deviation?.[metric] ?? null,
      reasons: gaps[metric],
      parts: metricParts(row, metric),
      detailed,
      lines: lines.map((l) => ({
        ...l,
        employeeName: names.get(l.employeeId) ?? null,
      })),
    };
  }

  /** Вся выборка в сортировке экрана; начисления — только с правом на основания. */
  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async exportData(
    access: AccessContext,
    query: ConsolidatedProjectsQuery & ConsolidatedProjectsOrder & Versioned,
  ) {
    const { head, rows, entries, costs } = await this.current(access, query);
    if (!head.unavailable && !head.canExport)
      throw new DomainError('FORBIDDEN');
    assertComplete(head);
    const sorted = sortPeriods(rows, query.sort, query.order);
    const gaps = new Map(entries.map((e) => [e.row, e.gaps]));
    const details = sorted.flatMap((row) =>
      access.allows(P.ACCRUAL_BASIS_READ, row.direction.id, {})
        ? (costs.get(row.projectPeriodId) ?? []).map((line) => ({ row, line }))
        : [],
    );
    return {
      head,
      rows: sorted.map((row) => ({ row, gaps: gaps.get(row) })),
      details,
      names: await this.names(details.map((d) => d.line)),
    };
  }

  private names(lines: readonly CostEntry[]) {
    return this.periods.employeeNames([
      ...new Set(lines.map((l) => l.employeeId)),
    ]);
  }

  private async current(
    access: AccessContext,
    query: ConsolidatedProjectsQuery & Versioned,
  ) {
    const report = await this.load(access, query);
    assertVersion(query.version, report.head.version);
    return report;
  }

  private async source(
    access: AccessContext,
    direction: ReportDirection,
    query: ConsolidatedProjectsQuery,
  ) {
    const own = { ...query, directionId: direction.id };
    if (direction.kind === 'ADWAVE') {
      const { head, rows, views } = await this.adwave.collect(access, own);
      return {
        head: { ...head, unlinked: null },
        entries: rows.map((row) => adwaveEntry(row, direction)),
        costs: rows.map(
          (r) =>
            [
              r.projectPeriodId,
              adwaveCosts(views.get(r.projectPeriodId)?.lines ?? []),
            ] as const,
        ),
      };
    }
    const { head, rows, views } = await this.production.collect(access, own);
    return {
      head,
      entries: rows.map((row) => productionEntry(row, direction)),
      costs: rows.map(
        (r) =>
          [
            r.projectPeriodId,
            productionCosts(views.get(r.projectPeriodId)?.costs.lines ?? []),
          ] as const,
      ),
    };
  }

  private async load(access: AccessContext, query: ConsolidatedProjectsQuery) {
    const directions = await this.directions.readable(
      access,
      economicsRight,
      query.directionId,
    );
    const { from, to } = reportRange(query, this.calendar.today());
    const filter: PeriodReportFilter = {
      projectId: query.projectId,
      responsibleUserId: query.responsibleUserId,
      completeness: query.completeness,
      negativeMargin: query.negativeMargin,
      belowPlan: query.belowPlan,
    };
    const loaded = [];
    // По очереди: у транзакции одно соединение, и точка сохранения относится к одному чтению
    for (const direction of directions)
      loaded.push({
        direction,
        source: await this.directions.attempt(direction, () =>
          this.source(access, direction, { ...filter, from, to }),
        ),
      });
    const entries = mergeEntries(
      loaded.flatMap((l) => l.source?.entries ?? []),
    );
    const rows = entries.map((e) => e.row);
    const sources = loaded.map(({ direction, source }) => ({
      direction,
      head: source?.head ?? null,
    }));
    const meta = consolidatedHead(access, sources, {
      kind: 'CONSOLIDATED_PROJECTS',
      from,
      to,
      filter,
    });
    const options = <T>(pick: (head: Loaded) => readonly T[]) =>
      sources.flatMap((s) => (s.head ? pick(s.head) : []));
    return {
      rows,
      entries,
      costs: new Map(loaded.flatMap((l) => l.source?.costs ?? [])),
      head: {
        ...meta,
        from,
        to,
        available: sources.reduce((n, s) => n + (s.head?.available ?? 0), 0),
        directions: sources.map((s) => ({
          ...sourceView(s),
          ...(s.head
            ? consolidatedTotals(
                rows.filter((r) => r.direction.id === s.direction.id),
              )
            : NO_TOTALS),
          unlinked: s.head?.unlinked ?? null,
        })),
        // Одно направление или сбой источника — общего итога нет (ТЗ 4.1 §3, §7)
        total:
          sources.length > 1 && !meta.unavailable
            ? consolidatedTotals(rows)
            : null,
        projects: reportOptions(options((h) => h.projects)),
        responsibles: reportOptions(options((h) => h.responsibles)),
      },
    };
  }
}

type Loaded = {
  readonly projects: readonly { readonly id: string; readonly name: string }[];
  readonly responsibles: readonly {
    readonly id: string;
    readonly name: string;
  }[];
};
/** Источник не ответил: ни нулей, ни количества. */
const NO_TOTALS = {
  periods: null,
  incomplete: null,
  totals: null,
  comparison: null,
  marginCheck: null,
} as const;
