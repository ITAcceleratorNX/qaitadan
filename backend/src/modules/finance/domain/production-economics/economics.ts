import type Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';
import type { PeriodPlan } from '../accruals/period-economics';
import { planCost } from '../accruals/plan-deviation';
import {
  blocks,
  type CostArticle,
  type ProductionCostGap,
  type ProductionCostLine,
  type ProductionCosts,
} from './costs';

export type ProductionGap =
  | ProductionCostGap
  | 'CHECK_MISSING'
  | 'PARAMETERS_MISSING'
  | 'ADMIN_BASE_MISSING';

/** Показатели с планом, фактом и отклонением (ТЗ 3.4 §4). */
export const PRODUCTION_PLAN_METRICS = [
  'check',
  'fot',
  'contractors',
  'team',
  'tax',
  'admin',
  'cost',
  'margin',
  'marginPct',
] as const;
export type ProductionPlanMetric = (typeof PRODUCTION_PLAN_METRICS)[number];
/** Сколько в стоимости команды подтверждённых и предварительных сумм */
export const PRODUCTION_METRICS = [
  ...PRODUCTION_PLAN_METRICS,
  'teamConfirmed',
  'teamPreliminary',
] as const;
export type ProductionMetric = (typeof PRODUCTION_METRICS)[number];

export type ProductionValues<K extends string = ProductionPlanMetric> =
  Readonly<Record<K, string | null>>;

export interface ProductionFigures {
  readonly values: ProductionValues<ProductionMetric>;
  readonly reasons: readonly ProductionGap[];
  /** Известная часть статей, когда посчитано не всё */
  readonly known: { readonly fot: string; readonly contractors: string };
  readonly complete: boolean;
}

const zero = (): Decimal => new MoneyDecimal(0);
const money = (value: Decimal | null) => value?.toFixed(2) ?? null;
const sum = (lines: readonly ProductionCostLine[]) =>
  lines.reduce((s, l) => s.plus(l.amount), zero());
const included = (lines: readonly ProductionCostLine[]) =>
  lines.filter((l) => l.exclusion === null);

/**
 * Расчётный факт периода Production. Пропуск блокирует только зависимые показатели: налог
 * известен без ФОТ, подряд — без оклада. Округляются лишь готовые суммы; отрицательная
 * маржа сохраняется, при нулевом чеке процента нет.
 */
export function productionEconomics(input: {
  readonly checkKzt: string | null;
  readonly profile: PeriodPlan['profile'] | null;
  readonly costs: ProductionCosts;
}): ProductionFigures {
  const { profile, costs } = input;
  const reasons = new Set<ProductionGap>(costs.problems.map((p) => p.code));
  const check =
    input.checkKzt === null ? null : new MoneyDecimal(input.checkKzt);
  if (!check) reasons.add('CHECK_MISSING');
  if (!profile) reasons.add('PARAMETERS_MISSING');
  const lines = included(costs.lines);
  const article = (name: CostArticle) => {
    const known = sum(lines.filter((l) => l.article === name));
    const gap = costs.problems.some((p) => blocks(p, name));
    return { known, value: gap ? null : known };
  };
  const fot = article('FOT');
  const contractors = article('CONTRACTORS');
  const team =
    fot.value && contractors.value ? fot.value.plus(contractors.value) : null;
  const confirmed = team && sum(lines.filter((l) => l.confirmed));
  const tax = check && profile ? check.times(profile.taxRate) : null;
  const revenue = profile
    ? new MoneyDecimal(profile.plannedProjectsCount).times(
        profile.avgAgencyCheck,
      )
    : null;
  if (revenue?.lte(0)) reasons.add('ADMIN_BASE_MISSING');
  const admin =
    check && profile && revenue?.gt(0)
      ? check.times(profile.adminExpensesTotal).div(revenue)
      : null;
  const cost = team && tax && admin ? team.plus(tax).plus(admin) : null;
  const margin = check && cost ? check.minus(cost) : null;
  const teamConfirmed = money(confirmed);
  return {
    values: {
      check: money(check),
      fot: money(fot.value),
      contractors: money(contractors.value),
      team: money(team),
      teamConfirmed,
      // Остаток, а не отдельное округление: две части всегда дают стоимость команды
      teamPreliminary:
        team && teamConfirmed
          ? new MoneyDecimal(team.toFixed(2)).minus(teamConfirmed).toFixed(2)
          : null,
      tax: money(tax),
      admin: money(admin),
      cost: money(cost),
      margin: money(margin),
      marginPct: margin && check?.gt(0) ? margin.div(check).toFixed(10) : null,
    },
    reasons: [...reasons],
    known: {
      fot: fot.known.toFixed(2),
      contractors: contractors.known.toFixed(2),
    },
    complete: margin !== null,
  };
}

/** Строка команды закреплённого плана. */
export interface PlanTeamLine {
  readonly roleId: string;
  /** null — получатель в калькуляторе не указан */
  readonly contractor: boolean | null;
  readonly total: string;
}

/**
 * План по статьям 3.4. Калькулятор хранит одну сумму команды вместе с подрядом: она и есть
 * плановая стоимость команды. ФОТ и подряд выделяются, только если получатель известен у
 * каждой строки, иначе — «Нет разбивки плана».
 */
export function productionPlan(
  plan: PeriodPlan,
  lines: readonly PlanTeamLine[],
): ProductionValues {
  const paid = lines.filter((l) => !new MoneyDecimal(l.total).isZero());
  const total = paid.reduce((s, l) => s.plus(l.total), zero());
  const detailed =
    paid.every((l) => l.contractor !== null) &&
    total.toFixed(2) === new MoneyDecimal(plan.fotTotal).toFixed(2);
  const contractors = detailed
    ? paid
        .filter((l) => l.contractor)
        .reduce((s, l) => s.plus(l.total), zero())
        .toFixed(2)
    : null;
  return {
    check: plan.checkAmount,
    fot: contractors
      ? new MoneyDecimal(plan.fotTotal).minus(contractors).toFixed(2)
      : null,
    contractors,
    team: plan.fotTotal,
    tax: plan.taxAmount,
    admin: plan.adminShare,
    cost: planCost(plan),
    margin: plan.margin,
    marginPct: plan.marginPct,
  };
}

/** Факт − план там, где известны обе стороны; маржинальность — в процентных пунктах. */
export function productionDeviation(
  plan: ProductionValues,
  fact: ProductionValues,
): ProductionValues {
  const of = (metric: ProductionPlanMetric) => {
    const [p, f] = [plan[metric], fact[metric]];
    if (p === null || f === null) return null;
    const delta = new MoneyDecimal(f).minus(p);
    return (metric === 'marginPct' ? delta.times(100) : delta).toFixed(2);
  };
  return Object.fromEntries(
    PRODUCTION_PLAN_METRICS.map((m) => [m, of(m)]),
  ) as Record<ProductionPlanMetric, string | null>;
}

export interface RoleComparison {
  readonly roleId: string | null;
  readonly plan: string | null;
  readonly fact: string;
  /** null — плана нет или факт неполон */
  readonly deviation: string | null;
}

/** Где возникло отклонение: план и факт по ролям проекта, самые заметные — первыми. */
export function compareRoles(
  plan: readonly PlanTeamLine[] | null,
  costs: ProductionCosts,
): RoleComparison[] {
  const lines = included(costs.lines);
  const roles = new Set([
    ...(plan ?? [])
      .filter((l) => !new MoneyDecimal(l.total).isZero())
      .map((l): string | null => l.roleId),
    ...lines.map((l) => l.roleId),
  ]);
  const complete = costs.problems.length === 0;
  const size = (v: string | null) => new MoneyDecimal(v ?? 0).abs();
  return [...roles]
    .map((roleId): RoleComparison => {
      const planned =
        plan &&
        plan
          .filter((l) => l.roleId === roleId)
          .reduce((s, l) => s.plus(l.total), zero());
      const fact = sum(lines.filter((l) => l.roleId === roleId));
      return {
        roleId,
        plan: money(planned),
        fact: fact.toFixed(2),
        deviation: planned && complete ? fact.minus(planned).toFixed(2) : null,
      };
    })
    .sort(
      (a, b) =>
        size(b.deviation).comparedTo(size(a.deviation)) ||
        (a.roleId ?? '').localeCompare(b.roleId ?? ''),
    );
}

export interface MonthCosts {
  readonly month: BusinessDate;
  readonly fot: string;
  readonly contractors: string;
  readonly confirmed: string;
  readonly preliminary: string;
}

/** Затраты по месяцам работы: чек по месяцам не делится, поэтому маржи здесь нет. */
export function costsByMonth(costs: ProductionCosts): MonthCosts[] {
  const lines = included(costs.lines);
  return [...new Set(lines.map((l) => l.month))].sort().map((month) => {
    const own = lines.filter((l) => l.month === month);
    const of = (test: (l: ProductionCostLine) => boolean) =>
      sum(own.filter(test)).toFixed(2);
    return {
      month,
      fot: of((l) => l.article === 'FOT'),
      contractors: of((l) => l.article === 'CONTRACTORS'),
      confirmed: of((l) => l.confirmed),
      preliminary: of((l) => !l.confirmed),
    };
  });
}

/** Поправки, начисленные позже месяца работы: их сумма и влияние на маржу периода. */
export function lateAdjustments(costs: ProductionCosts) {
  const late = included(costs.lines).filter(
    (l) => l.adjustsAccrualId !== null && l.registeredMonth > l.month,
  );
  if (late.length === 0) return null;
  const amount = sum(late);
  return {
    count: late.length,
    amount: amount.toFixed(2),
    marginEffect: amount.neg().toFixed(2),
    lastAt:
      late
        .map((l) => l.registeredAt)
        .sort()
        .at(-1) ?? null,
  };
}

/** Премии и комиссии с привязкой к проекту: показаны отдельно, в расходы не входят. */
export function separateBonuses(costs: ProductionCosts) {
  const own = costs.lines.filter((l) => l.exclusion === 'BONUS_RULE_MISSING');
  return own.length ? sum(own).toFixed(2) : null;
}
