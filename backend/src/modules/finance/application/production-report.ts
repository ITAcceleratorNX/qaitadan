import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../platform/http/page';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import type { BusinessDate } from '../../../platform/time/business-date';
import {
  filterPeriods,
  sortPeriods,
  type PeriodReportFilter,
} from '../domain/period-report';
import {
  productionComposition,
  productionTotals,
  type ProductionMetric,
  type ProductionSort,
} from '../domain/production-economics';
import {
  assertExportable,
  assertReport,
  assertVersion,
  canExport,
  reportOptions,
  reportRange,
  reportState,
  reportVersion,
} from './adwave-report-meta';
import { productionRow } from './production-card';
import { ProductionEconomics } from './production-economics';
import { ProductionEconomicsSources } from './production-economics-source';
import { ProjectEconomicsSources } from './project-economics.service';

export interface ProductionReportQuery extends PeriodReportFilter {
  readonly directionId?: string;
  /** Начало договорного периода, обе границы включительно; по умолчанию — текущий месяц */
  readonly from?: BusinessDate;
  readonly to?: BusinessDate;
}
export interface ProductionReportOrder {
  readonly sort: ProductionSort;
  readonly order: 'asc' | 'desc';
}
type Versioned = { readonly version: string };

const SNAPSHOT = { isolationLevel: 'RepeatableRead' } as const;

/**
 * Сводный отчёт Production (ТЗ 3.5): те же показатели, что в карточке проекта. Каждый
 * запрос собирается целиком на одном снимке базы; ничего не записывает.
 */
@Injectable()
export class ProductionReport {
  constructor(
    private readonly periods: ProjectEconomicsSources,
    private readonly economics: ProductionEconomics,
    private readonly sources: ProductionEconomicsSources,
    private readonly calendar: BusinessCalendar,
  ) {}

  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async summary(access: AccessContext, query: ProductionReportQuery) {
    return (await this.collect(access, query)).head;
  }

  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async rows(
    access: AccessContext,
    query: ProductionReportQuery & ProductionReportOrder & Versioned,
    page: PageRequest,
  ) {
    const { head, rows } = await this.collect(access, query);
    assertVersion(query.version, head.version);
    const { skip, take } = pageWindow(page);
    return toPage(
      sortPeriods(rows, query.sort, query.order).slice(skip, skip + take),
      rows.length,
      page,
    );
  }

  /** Какие периоды вошли в показатель, какие исключены и почему. */
  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async metric(
    access: AccessContext,
    query: ProductionReportQuery & Versioned,
    metric: ProductionMetric,
  ) {
    const { head, rows } = await this.collect(access, query);
    assertVersion(query.version, head.version);
    return {
      metric,
      ...head.totals[metric],
      items: productionComposition(
        sortPeriods(rows, 'project', 'asc'),
        metric,
      ).map(({ row, included, reasons }) => ({
        projectPeriodId: row.projectPeriodId,
        projectId: row.projectId,
        projectName: row.projectName,
        startsOn: row.startsOn,
        endsOn: row.endsOn,
        included,
        value: row.fact[metric],
        reasons,
      })),
    };
  }

  /** Вся выборка в сортировке экрана; строки затрат — только с правом на основания. */
  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async exportData(
    access: AccessContext,
    query: ProductionReportQuery & ProductionReportOrder & Versioned,
  ) {
    const { head, rows, views } = await this.collect(access, query, true);
    assertVersion(query.version, head.version);
    assertExportable(head.state);
    const sorted = sortPeriods(rows, query.sort, query.order);
    const details = access.allows(P.ACCRUAL_BASIS_READ, head.directionId, {})
      ? sorted.flatMap((row) =>
          (views.get(row.projectPeriodId)?.costs.lines ?? []).map((line) => ({
            row,
            line,
          })),
        )
      : null;
    const lines = (details ?? []).map((d) => d.line);
    return {
      head,
      rows: sorted,
      details,
      names: await this.periods.employeeNames([
        ...new Set(lines.map((l) => l.employeeId)),
      ]),
      roles: await this.sources.roleNames([
        ...new Set(lines.flatMap((l) => l.roleId ?? [])),
      ]),
    };
  }

  /** Направление без оплаты AdWave, экономику которого читатель видит. */
  private async direction(access: AccessContext, id?: string) {
    const rows = await this.sources.directions(id);
    if (rows.length === 0)
      throw new DomainError('PRODUCTION_DIRECTION_UNAVAILABLE');
    const row = rows.find((d) =>
      access.allows(P.PROJECT_FINANCE_READ, d.id, {}),
    );
    if (!row) throw new DomainError('FORBIDDEN');
    return row;
  }

  /** Отчёт целиком: сводный отчёт двух направлений (ТЗ 4.1) читает его в своей транзакции. */
  async collect(
    access: AccessContext,
    query: ProductionReportQuery,
    exporting = false,
  ) {
    const direction = await this.direction(access, query.directionId);
    const directionId = direction.id;
    assertReport(access, directionId, exporting);
    const { from, to } = reportRange(query, this.calendar.today());
    const filter: PeriodReportFilter = {
      projectId: query.projectId,
      responsibleUserId: query.responsibleUserId,
      completeness: query.completeness,
      negativeMargin: query.negativeMargin,
      belowPlan: query.belowPlan,
    };
    const periods = await this.periods.startingIn(access, {
      directionId,
      from,
      to,
    });
    const views = await this.economics.views(periods);
    const all = periods.flatMap((p) => {
      const view = views.get(p.projectPeriodId);
      return view ? [productionRow(p, view)] : [];
    });
    const rows = filterPeriods(all, filter);
    const states = rows.flatMap(
      (r) => views.get(r.projectPeriodId)?.state ?? [],
    );
    // Строки без проекта общие для компании: направление им не приписывается
    const unlinked = access.allows(P.ACCRUAL_BASIS_READ, null, {})
      ? await this.sources.unlinked(from, to)
      : null;
    const content = {
      kind: 'PRODUCTION',
      directionId,
      from,
      to,
      filter,
      rows,
      unlinked,
    };
    return {
      rows,
      views,
      head: {
        version: reportVersion(access, content),
        directionId,
        directionName: direction.name,
        currency: 'KZT' as const,
        from,
        to,
        state: reportState(states.map((s) => s.freshness)),
        updatedAt:
          states
            .flatMap((s) => s.updatedAt ?? [])
            .sort()
            .at(-1) ?? null,
        canExport: canExport(access, directionId),
        available: all.length,
        ...productionTotals(rows),
        unlinked,
        projects: reportOptions(
          all.map((r) => ({ id: r.projectId, name: r.projectName })),
        ),
        responsibles: reportOptions(all.flatMap((r) => r.responsible ?? [])),
      },
    };
  }
}
