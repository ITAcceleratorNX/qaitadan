import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type AccessContext, P } from '../../../access/policy';
import type { Page, PageRequest } from '../../../platform/http/page';
import type { BusinessDate } from '../../../platform/time/business-date';
import type { EconomicsFigures } from '../domain/adwave-economics';
import {
  planCost,
  type EconomicsDeviation,
} from '../domain/accruals/plan-deviation';
import type { PeriodPlan } from '../domain/accruals/period-economics';
import type { EconomicsPeriodRow } from './project-economics-row';
import { AdwaveEconomics, type AdwaveEconomicsState } from './adwave-economics';
import { ProductionEconomics } from './production-economics';
import { productionCard, type ProductionCard } from './production-card';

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

export interface ProjectEconomicsView {
  readonly projectPeriodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly directionId: string;
  readonly seqNo: number;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
  readonly currency: 'KZT';
  readonly checkKzt: string | null;
  readonly plan: (PeriodPlan & { readonly costTotal: string }) | null;
  /** ФОТ здесь — вся команда, как в калькуляторе: у Production вместе с подрядом */
  readonly actual: EconomicsFigures;
  readonly deviation: EconomicsDeviation | null;
  /** Свежесть, версии расчётов и причины неполноты; null — направление без оплаты AdWave */
  readonly adwave: AdwaveEconomicsState | null;
  /** Статьи ТЗ 3.4, версия и причины; null — направление с оплатой AdWave */
  readonly production: ProductionCard | null;
}

type AdwaveView =
  Awaited<ReturnType<AdwaveEconomics['views']>> extends Map<string, infer V>
    ? V
    : never;
type Views = {
  readonly adwave: ReadonlyMap<string, AdwaveView>;
  readonly production: Awaited<ReturnType<ProductionEconomics['views']>>;
};

function view(row: EconomicsPeriodRow, views: Views): ProjectEconomicsView {
  const { plan } = row.source;
  const adwave = views.adwave.get(row.projectPeriodId);
  const production = views.production.get(row.projectPeriodId);
  const card = production && productionCard(row, production);
  const own = adwave ?? card;
  if (!own) throw new Error(`No economics for period ${row.projectPeriodId}`);
  return {
    projectPeriodId: row.projectPeriodId,
    projectId: row.projectId,
    projectName: row.projectName,
    directionId: row.directionId,
    seqNo: row.seqNo,
    startsOn: row.source.startsOn,
    endsOn: row.source.endsOn,
    currency: 'KZT',
    plan: plan && { ...plan, costTotal: planCost(plan) },
    checkKzt: own.checkKzt,
    actual: own.actual,
    deviation: own.deviation,
    adwave: adwave?.state ?? null,
    production: card?.production ?? null,
  };
}

/** Кто именно не посчитан — часть оснований: без права на них остаётся только причина. */
function withoutPeople(economics: ProjectEconomicsView): ProjectEconomicsView {
  const { adwave, production } = economics;
  return {
    ...economics,
    adwave: adwave && {
      ...adwave,
      problems: distinct(
        adwave.problems.map(({ code, month, issue }) => ({
          code,
          month,
          issue,
        })),
      ),
    },
    production: production && {
      ...production,
      problems: distinct(
        production.problems.map(({ code, article, month, issue }) => ({
          code,
          article,
          month,
          issue,
        })),
      ),
    },
  };
}

function distinct<T>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = JSON.stringify(item);
    return !seen.has(key) && seen.add(key);
  });
}

/** Экономика проекта: план против расчётного факта по договорным периодам. */
@Injectable()
export class ProjectEconomicsService {
  constructor(
    private readonly sources: ProjectEconomicsSources,
    private readonly adwave: AdwaveEconomics,
    private readonly production: ProductionEconomics,
  ) {}

  @Transactional()
  async list(
    access: AccessContext,
    filter: ProjectEconomicsFilter,
  ): Promise<Page<ProjectEconomicsView>> {
    const page = await this.sources.page(access, filter);
    const views = await this.views(page.items);
    return {
      ...page,
      items: page.items.map((row) => withoutPeople(view(row, views))),
    };
  }

  @Transactional()
  async get(
    access: AccessContext,
    projectPeriodId: string,
  ): Promise<ProjectEconomicsView> {
    const row = await this.sources.one(access, projectPeriodId);
    const economics = view(row, await this.views([row]));
    return access.allows(P.ACCRUAL_BASIS_READ, row.directionId, {})
      ? this.named(economics)
      : withoutPeople(economics);
  }

  private async views(rows: readonly EconomicsPeriodRow[]): Promise<Views> {
    return {
      adwave: await this.adwave.views(rows),
      production: await this.production.views(rows),
    };
  }

  private async named(economics: ProjectEconomicsView) {
    const { adwave, production } = economics;
    const names = await this.sources.employeeNames(
      [...(adwave?.problems ?? []), ...(production?.problems ?? [])].flatMap(
        (p) => p.employeeId ?? [],
      ),
    );
    const name = <T extends { readonly employeeId?: string }>(p: T) => ({
      ...p,
      employeeName: names.get(p.employeeId ?? '') ?? null,
    });
    return {
      ...economics,
      adwave: adwave && { ...adwave, problems: adwave.problems.map(name) },
      production: production && {
        ...production,
        problems: production.problems.map(name),
      },
    };
  }
}
