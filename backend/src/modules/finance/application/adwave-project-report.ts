import { Injectable } from '@nestjs/common';
import { TransactionHost, Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../platform/http/page';
import { MoneyDecimal } from '../../../platform/money/money';
import {
  addDays,
  addMonths,
  businessDateToUtc,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import { planCost } from '../domain/accruals/plan-deviation';
import {
  factMinusPlan,
  filterProjects,
  metricComposition,
  projectTotals,
  sortProjects,
  type ProjectMetric,
  type ProjectReportFilter,
  type ProjectReportRow,
  type ProjectSort,
  type ReportReason,
} from '../domain/adwave-report';
import { AdwaveEconomics } from './adwave-economics';
import { AdwavePayrollService } from './adwave-payroll.service';
import type { EconomicsPeriodRow } from './project-economics-row';
import { ProjectEconomicsSources } from './project-economics.service';
import {
  assertExportable,
  assertReport,
  assertVersion,
  canExport,
  reportState,
  reportVersion,
} from './adwave-report-meta';

export interface ProjectReportQuery extends ProjectReportFilter {
  readonly directionId?: string;
  /** Начало договорного периода, обе границы включительно; по умолчанию — текущий месяц */
  readonly from?: BusinessDate;
  readonly to?: BusinessDate;
}
export interface ProjectReportOrder {
  readonly sort: ProjectSort;
  readonly order: 'asc' | 'desc';
}

const MAX_RANGE_DAYS = 366;
const SNAPSHOT = { isolationLevel: 'RepeatableRead' } as const;
type AdwaveView =
  Awaited<ReturnType<AdwaveEconomics['views']>> extends Map<string, infer V>
    ? V
    : never;

/**
 * Отчёт AdWave «Экономика проектов» (ТЗ 2.7 §3): только чтение готовых показателей 2.6.
 * Каждый запрос собирает отчёт целиком на одном снимке базы, поэтому сводка, строки,
 * расшифровка и выгрузка одной версии всегда сходятся.
 */
@Injectable()
export class AdwaveProjectReport {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly payroll: AdwavePayrollService,
    private readonly sources: ProjectEconomicsSources,
    private readonly economics: AdwaveEconomics,
    private readonly calendar: BusinessCalendar,
  ) {}

  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async summary(access: AccessContext, query: ProjectReportQuery) {
    const report = await this.load(access, query);
    return report.head;
  }

  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async rows(
    access: AccessContext,
    query: ProjectReportQuery & ProjectReportOrder & { version: string },
    page: PageRequest,
  ) {
    const { head, rows } = await this.load(access, query);
    assertVersion(query.version, head.version);
    const sorted = sortProjects(rows, query.sort, query.order);
    const { skip, take } = pageWindow(page);
    return toPage(sorted.slice(skip, skip + take), rows.length, page);
  }

  /** Какие периоды вошли в показатель, какие исключены и почему. */
  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async metric(
    access: AccessContext,
    query: ProjectReportQuery & { version: string },
    metric: ProjectMetric,
  ) {
    const { head, rows } = await this.load(access, query);
    assertVersion(query.version, head.version);
    const sorted = sortProjects(rows, 'project', 'asc');
    return {
      metric,
      ...head.totals[metric],
      items: metricComposition(sorted, metric).map((c) => ({
        projectPeriodId: c.row.projectPeriodId,
        projectId: c.row.projectId,
        projectName: c.row.projectName,
        startsOn: c.row.startsOn,
        endsOn: c.row.endsOn,
        included: c.included,
        value: c.row.fact[metric],
        reasons: c.reasons,
      })),
    };
  }

  /** Период: план, факт и отклонение по статьям, версии источников и последние правки. */
  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async period(
    access: AccessContext,
    query: ProjectReportQuery & { version: string },
    periodId: string,
  ) {
    const { head, rows, views } = await this.load(access, query);
    assertVersion(query.version, head.version);
    const row = rows.find((r) => r.projectPeriodId === periodId);
    const state = views.get(periodId)?.state;
    if (!row || !state) throw new DomainError('NOT_FOUND');
    return {
      ...row,
      runs: state.runs,
      checkSource: state.checkSource,
      profileSource: state.profileSource,
      changes: await this.changes(head.directionId, row),
    };
  }

  /** Все строки в сортировке экрана и строки ФОТ — для книги Excel. */
  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async exportData(
    access: AccessContext,
    query: ProjectReportQuery & ProjectReportOrder & { version: string },
  ) {
    const { head, rows, views } = await this.load(access, query, true);
    assertVersion(query.version, head.version);
    assertExportable(head.state);
    const sorted = sortProjects(rows, query.sort, query.order);
    const details = access.allows(P.ACCRUAL_BASIS_READ, head.directionId, {})
      ? sorted.flatMap((row) =>
          (views.get(row.projectPeriodId)?.lines ?? []).map((line) => ({
            row,
            line,
          })),
        )
      : null;
    const names = await this.sources.employeeNames([
      ...new Set((details ?? []).map((d) => d.line.employeeId)),
    ]);
    return { head, rows: sorted, details, names };
  }

  private async load(
    access: AccessContext,
    query: ProjectReportQuery,
    exporting = false,
  ) {
    const directionId = await this.payroll.direction(
      access,
      P.PROJECT_FINANCE_READ,
      query.directionId,
    );
    assertReport(access, directionId, exporting);
    const month = firstDayOfMonth(this.calendar.today());
    const from = query.from ?? month;
    const to = query.to ?? addDays(addMonths(firstDayOfMonth(from), 1), -1);
    if (from > to || addDays(from, MAX_RANGE_DAYS) < to)
      throw new DomainError('ANALYTICS_RANGE_INVALID');
    const filter: ProjectReportFilter = {
      projectId: query.projectId,
      responsibleUserId: query.responsibleUserId,
      completeness: query.completeness,
      negativeMargin: query.negativeMargin,
      belowPlan: query.belowPlan,
    };
    const periods = await this.sources.startingIn(access, {
      directionId,
      from,
      to,
    });
    const views = await this.economics.views(periods);
    const all = periods.flatMap((p) => {
      const view = views.get(p.projectPeriodId);
      return view ? [reportRow(p, view)] : [];
    });
    const rows = filterProjects(all, filter);
    const states = rows.flatMap(
      (r) => views.get(r.projectPeriodId)?.state ?? [],
    );
    const content = {
      kind: 'PROJECTS',
      directionId,
      from,
      to,
      filter,
      rows,
      states,
      plans: periods.map((p) => p.source.plan?.calculationId ?? null),
    };
    const unique = (items: readonly { id: string; name: string }[]) =>
      [...new Map(items.map((i) => [i.id, i])).values()].sort((a, b) =>
        a.name.localeCompare(b.name, 'ru'),
      );
    return {
      rows,
      views,
      head: {
        version: reportVersion(access, content),
        directionId,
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
        ...projectTotals(rows),
        // Списки фильтров — по всему диапазону, а не по отобранным строкам
        projects: unique(
          all.map((r) => ({ id: r.projectId, name: r.projectName })),
        ),
        responsibles: unique(all.flatMap((r) => r.responsible ?? [])),
      },
    };
  }

  /** Правки, из-за которых пересчитались месяцы периода: без сумм и имён. */
  private async changes(directionId: string, row: ProjectReportRow) {
    const rows = await this.txHost.tx.adwavePayrollChange.findMany({
      where: {
        projectId: row.projectId,
        refresh: {
          directionId,
          month: {
            gte: businessDateToUtc(firstDayOfMonth(row.startsOn)),
            lte: businessDateToUtc(row.endsOn),
          },
        },
      },
      select: {
        sourceType: true,
        createdAt: true,
        refresh: { select: { month: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
    });
    // Одна правка ставит задание на каждый месяц: показываем её один раз
    const seen = new Set<string>();
    return rows.flatMap((r) => {
      const key = `${r.sourceType}/${r.createdAt.toISOString()}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [
        { sourceType: r.sourceType, createdAt: r.createdAt.toISOString() },
      ];
    });
  }
}

function reportRow(
  period: EconomicsPeriodRow,
  view: AdwaveView,
): ProjectReportRow {
  const { actual, state } = view;
  const { plan } = period.source;
  // Доля оклада подтверждается вместе с ведомостью: делим её так же, как части
  const salary = (confirmed: boolean) =>
    view.lines
      .filter((l) => l.kind === 'SALARY' && l.confirmed === confirmed)
      .reduce((s, l) => s.plus(l.amount), new MoneyDecimal(0));
  const fotConfirmed =
    actual.fotTotal &&
    salary(true).plus(actual.fotApproved).toDecimalPlaces(2).toFixed(2);
  const fact = {
    check: view.checkKzt,
    fot: actual.fotTotal,
    fotConfirmed,
    // Остаток, а не отдельное округление: две части всегда дают ФОТ
    fotPreliminary:
      actual.fotTotal && fotConfirmed
        ? new MoneyDecimal(actual.fotTotal).minus(fotConfirmed).toFixed(2)
        : null,
    tax: actual.taxAmount,
    admin: actual.adminShare,
    cost: actual.costTotal,
    margin: actual.margin,
    marginPct: actual.marginPct,
  };
  const { deviation } = view;
  return {
    projectPeriodId: period.projectPeriodId,
    projectId: period.projectId,
    projectName: period.projectName,
    seqNo: period.seqNo,
    startsOn: period.source.startsOn,
    endsOn: period.source.endsOn,
    responsible: period.responsible,
    fact,
    plan: plan && {
      check: plan.checkAmount,
      fot: plan.fotTotal,
      tax: plan.taxAmount,
      admin: plan.adminShare,
      cost: planCost(plan),
      margin: plan.margin,
      marginPct: plan.marginPct,
    },
    deviation: plan &&
      deviation && {
        check: factMinusPlan(fact.check, plan.checkAmount),
        fot: deviation.fotTotal,
        tax: deviation.taxAmount,
        admin: deviation.adminShare,
        cost: deviation.costTotal,
        margin: deviation.margin,
        marginPct: deviation.marginPoints,
      },
    complete: actual.status === 'CALCULATED',
    fotKnown: actual.fotKnown,
    refund: state.refundKzt,
    reasons: reasons(actual.reasons, state.problems),
  };
}

/** Причины без людей: кто именно не посчитан — в расшифровке по праву на основания. */
function reasons(
  codes: readonly string[],
  problems: readonly { code: string; month?: string; issue?: string }[],
): ReportReason[] {
  const seen = new Set<string>();
  return codes
    .flatMap((code): ReportReason[] => {
      const own = problems.filter((p) => p.code === code);
      return own.length
        ? own.map((p) => ({
            code,
            ...(p.month && { month: p.month }),
            ...(p.issue && { issue: p.issue }),
          }))
        : [{ code }];
    })
    .filter((r) => {
      const key = JSON.stringify(r);
      return !seen.has(key) && seen.add(key);
    });
}
