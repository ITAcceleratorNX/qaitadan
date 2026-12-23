import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type AccessContext, P } from '../../../access/policy';
import { MoneyDecimal } from '../../../platform/money/money';
import type { Page, PageRequest } from '../../../platform/http/page';
import type { BusinessDate } from '../../../platform/time/business-date';
import type { EconomicsFigures } from '../domain/adwave-economics';
import type { ActualEconomics } from '../domain/accruals/actual-economics';
import { planCost } from '../domain/accruals/plan-deviation';
import type { EconomicsPeriodRow } from './project-economics-row';
import { AdwaveEconomics, type AdwaveEconomicsState } from './adwave-economics';
import {
  periodEconomics,
  type PeriodEconomics,
  type PeriodPlan,
  type PeriodEconomicsSource,
  type SalaryShare,
} from '../domain/accruals/period-economics';

export interface ProjectEconomicsFilter extends PageRequest {
  readonly projectId?: string;
  readonly directionId?: string;
}

/** Чтение источников в области `project.finance.read` (ADR-29 D7–D8). */
export abstract class ProjectEconomicsSources {
  abstract page(
    access: AccessContext,
    filter: ProjectEconomicsFilter,
  ): Promise<Page<EconomicsPeriodRow>>;
  abstract one(
    access: AccessContext,
    projectPeriodId: string,
  ): Promise<EconomicsPeriodRow>;
  /** Все периоды направления, начавшиеся в диапазоне дат включительно (ТЗ 2.7 §2). */
  abstract startingIn(
    access: AccessContext,
    range: {
      readonly directionId: string;
      readonly from: BusinessDate;
      readonly to: BusinessDate;
    },
  ): Promise<EconomicsPeriodRow[]>;
  /** ФИО для разбивки ФОТ: экран показывает людей, а не id. */
  abstract employeeNames(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
}

export interface ProjectEconomicsView extends Omit<
  PeriodEconomics,
  'salaryShares' | 'actual' | 'plan'
> {
  readonly currency: 'KZT';
  readonly plan: (PeriodPlan & { readonly costTotal: string }) | null;
  readonly actual: ActualEconomics | EconomicsFigures;
  /** Свежесть, версии расчётов и причины неполноты; null — направление без оплаты AdWave */
  readonly adwave: AdwaveEconomicsState | null;
  readonly projectPeriodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly directionId: string;
  readonly seqNo: number;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
}

/** ФОТ периода по сотрудникам: ставки и оклады — только с правом на основания. */
export interface ProjectEconomicsDetailView extends ProjectEconomicsView {
  readonly fot?: readonly {
    readonly employeeId: string;
    readonly employeeName: string;
    readonly kind: string;
    readonly status: string;
    readonly count: number;
    readonly amountKzt: string;
  }[];
  readonly salaryShares?: readonly (SalaryShare & {
    readonly employeeName: string;
  })[];
}

type AdwaveView =
  Awaited<ReturnType<AdwaveEconomics['views']>> extends Map<string, infer V>
    ? V
    : never;

function view(row: EconomicsPeriodRow, adwave: AdwaveView | undefined) {
  const { salaryShares, ...common } = periodEconomics(row.source);
  const { plan } = row.source;
  return {
    economics: {
      projectPeriodId: row.projectPeriodId,
      projectId: row.projectId,
      projectName: row.projectName,
      directionId: row.directionId,
      seqNo: row.seqNo,
      startsOn: row.source.startsOn,
      endsOn: row.source.endsOn,
      currency: 'KZT' as const,
      ...common,
      ...(adwave && {
        checkKzt: adwave.checkKzt,
        actual: adwave.actual,
        deviation: adwave.deviation,
      }),
      plan: plan && { ...plan, costTotal: planCost(plan) },
      adwave: adwave?.state ?? null,
    },
    salaryShares,
  };
}

/** Кто именно не посчитан — часть оснований: без права на них остаётся только причина. */
function withoutPeople(economics: ProjectEconomicsView): ProjectEconomicsView {
  const { adwave } = economics;
  if (!adwave) return economics;
  const seen = new Set<string>();
  const problems = adwave.problems
    .map(({ code, month, issue }) => ({ code, month, issue }))
    .filter((p) => {
      const key = JSON.stringify(p);
      return !seen.has(key) && seen.add(key);
    });
  return { ...economics, adwave: { ...adwave, problems } };
}

/** Строки ФОТ периода по сотруднику, виду и статусу: количество и сумма в тенге. */
function fotGroups(lines: PeriodEconomicsSource['lines']) {
  const groups = new Map<
    string,
    {
      employeeId: string;
      kind: string;
      status: string;
      count: number;
      sum: InstanceType<typeof MoneyDecimal>;
    }
  >();
  for (const line of lines) {
    const key = `${line.employeeId}:${line.kind}:${line.status}`;
    const group = groups.get(key) ?? {
      employeeId: line.employeeId,
      kind: line.kind,
      status: line.status,
      count: 0,
      sum: new MoneyDecimal(0),
    };
    group.count += 1;
    group.sum = group.sum.plus(line.amountKzt ?? 0);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ sum, ...group }) => ({
    ...group,
    amountKzt: sum.toFixed(2),
  }));
}

/** Экономика проекта: план против расчётного факта по договорным периодам. */
@Injectable()
export class ProjectEconomicsService {
  constructor(
    private readonly sources: ProjectEconomicsSources,
    private readonly adwave: AdwaveEconomics,
  ) {}

  @Transactional()
  async list(
    access: AccessContext,
    filter: ProjectEconomicsFilter,
  ): Promise<Page<ProjectEconomicsView>> {
    const page = await this.sources.page(access, filter);
    const adwave = await this.adwave.views(page.items);
    return {
      ...page,
      items: page.items.map((row) =>
        withoutPeople(view(row, adwave.get(row.projectPeriodId)).economics),
      ),
    };
  }

  @Transactional()
  async get(
    access: AccessContext,
    projectPeriodId: string,
  ): Promise<ProjectEconomicsDetailView> {
    const row = await this.sources.one(access, projectPeriodId);
    const adwave = await this.adwave.views([row]);
    const { economics, salaryShares } = view(
      row,
      adwave.get(row.projectPeriodId),
    );
    if (!access.allows(P.ACCRUAL_BASIS_READ, row.directionId, {}))
      return withoutPeople(economics);
    // ФОТ AdWave по сотрудникам — отдельной расшифровкой, постранично
    if (economics.adwave) return this.named(economics);
    const groups = fotGroups(row.source.lines);
    const names = await this.sources.employeeNames([
      ...new Set([
        ...groups.map((group) => group.employeeId),
        ...salaryShares.map((share) => share.employeeId),
      ]),
    ]);
    const name = (id: string) => names.get(id) ?? '';
    return {
      ...economics,
      fot: groups.map((group) => ({
        ...group,
        employeeName: name(group.employeeId),
      })),
      salaryShares: salaryShares.map((share) => ({
        ...share,
        employeeName: name(share.employeeId),
      })),
    };
  }

  private async named(economics: ProjectEconomicsView) {
    const { adwave } = economics;
    if (!adwave) return economics;
    const names = await this.sources.employeeNames(
      adwave.problems.flatMap((p) => p.employeeId ?? []),
    );
    return {
      ...economics,
      adwave: {
        ...adwave,
        problems: adwave.problems.map((p) => ({
          ...p,
          employeeName: names.get(p.employeeId ?? '') ?? null,
        })),
      },
    };
  }
}
