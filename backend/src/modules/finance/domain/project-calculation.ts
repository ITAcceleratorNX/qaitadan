import { MoneyDecimal } from '../../../platform/money/money';
import {
  economicsFormula,
  financeDecimal,
  type EconomicsRoleInput,
} from './economics-formula';

export type RateScheme =
  | 'FIXED'
  | 'PER_PROJECT'
  | 'FIXED_PLUS_PER_PROJECT'
  | 'PER_UNIT'
  | 'MANUAL'
  | 'COMMISSION';
export interface RateTier {
  readonly fromVolume: string;
  readonly toVolume: string | null;
  readonly fromInclusive: boolean;
  readonly toInclusive: boolean;
  readonly rate: string;
}
/** Действующая базовая ставка роли (Backend №3): только то, что нужно формуле. */
export interface RateCardTerms {
  readonly scheme: RateScheme;
  readonly baseSalary: string | null;
  readonly plannedProjectsPerPerson: number | null;
  readonly ratePerProject: string | null;
  readonly tiers: readonly RateTier[];
}
export interface ResourceRequest {
  readonly projectRoleId: string;
  readonly quantity: number;
  readonly participates: boolean;
  readonly units?: string | null;
  readonly manualAmount?: string | null;
}
export interface FinancialProfile {
  readonly taxRate: string;
  readonly plannedProjectsCount: number;
  readonly avgAgencyCheck: string;
  readonly adminExpensesTotal: string;
}
export const CALCULATION_PROBLEMS = {
  PRICE_REQUIRED: 'Укажите цену проекта для клиента больше нуля',
  SERVICES_REQUIRED: 'Выберите хотя бы одну услугу или пакет',
  TEAM_REQUIRED: 'Включите в команду хотя бы один ресурс',
  PARAMETERS_MISSING:
    'Нет действующего финансового профиля на дату расчёта — обратитесь к CEO',
  PLANNED_REVENUE_INVALID:
    'В финансовом профиле плановая выручка не больше нуля — обратитесь к CEO',
  RATE_MISSING: 'Для роли нет действующей базовой ставки',
  RATE_AMBIGUOUS: 'Для роли действует несколько базовых ставок',
  RATE_INCOMPLETE: 'Базовая ставка роли заполнена не полностью',
  SALARY_BASE_MISSING:
    'У роли только оклад без планового числа проектов — долю на проект не рассчитать',
  UNITS_REQUIRED: 'Укажите плановый объём для сдельной ставки',
  TIER_MISSING: 'Объём не попадает ни в один диапазон сдельной ставки',
  MANUAL_AMOUNT_REQUIRED: 'Укажите сумму для ручной ставки',
} as const;
export type CalculationProblemCode = keyof typeof CALCULATION_PROBLEMS;
export interface CalculationProblem {
  readonly code: CalculationProblemCode;
  readonly projectRoleId?: string;
}
export interface CalculationLine extends EconomicsRoleInput {
  readonly projectRoleId: string;
  readonly scheme: RateScheme | null;
  readonly fixedShare: string;
  readonly lineTotal: string;
}
export interface CalculationTotals {
  readonly price: string;
  readonly plannedRevenue: string;
  readonly fotTotal: string;
  readonly taxAmount: string;
  readonly marginBeforeAdmin: string;
  readonly adminShare: string;
  readonly costTotal: string;
  readonly margin: string;
  /** Доля M / P, 10 знаков: так хранится в снимке. */
  readonly marginRatio: string;
  /** Маржинальность в процентах, 2 знака half-up. */
  readonly marginPct: string;
  /** Цена без убытка; null, если знаменатель не больше нуля. */
  readonly breakEvenPrice: string | null;
  readonly formulaVersion: string;
}
export interface ProjectCalculationInput {
  readonly price: string | null;
  readonly servicesCount: number;
  readonly profile: FinancialProfile | null;
  readonly resources: readonly ResourceRequest[];
  readonly ratesByRole: ReadonlyMap<string, readonly RateCardTerms[]>;
}
export interface ProjectCalculation {
  readonly complete: boolean;
  readonly problems: readonly CalculationProblem[];
  readonly negativeMargin: boolean;
  readonly lines: readonly CalculationLine[];
  readonly totals: CalculationTotals | null;
}

const ZERO = '0';
const excluded = { salary: ZERO, plannedProjects: ZERO, ratePerProject: ZERO };
type Terms = Omit<EconomicsRoleInput, 'participates'>;
type Resolved =
  | { terms: Terms; scheme: RateScheme | null }
  | { problem: CalculationProblemCode };

/** Плановые показатели одного ресурса по схеме оплаты. 0 — только у явно отсутствующего компонента. */
export function resourceTerms(
  request: ResourceRequest,
  cards: readonly RateCardTerms[],
): Resolved {
  if (!request.participates) return { terms: excluded, scheme: null };
  if (cards.length > 1) return { problem: 'RATE_AMBIGUOUS' };
  const [card] = cards;
  if (!card) return { problem: 'RATE_MISSING' };
  const terms = schemeTerms(card, request);
  return terms === null
    ? { problem: 'RATE_INCOMPLETE' }
    : 'problem' in terms
      ? terms
      : { terms, scheme: card.scheme };
}
function schemeTerms(
  card: RateCardTerms,
  request: ResourceRequest,
): Terms | { problem: CalculationProblemCode } | null {
  const { baseSalary: salary, plannedProjectsPerPerson: projects } = card;
  const rate = card.ratePerProject;
  const fixed =
    salary !== null && projects !== null && projects > 0
      ? { salary, plannedProjects: String(projects) }
      : null;
  switch (card.scheme) {
    case 'FIXED':
      // Оклад без числа проектов (так хранит Backend №3) на проект не распределяется.
      return fixed
        ? { ...fixed, ratePerProject: ZERO }
        : { problem: 'SALARY_BASE_MISSING' };
    case 'PER_PROJECT':
      return rate === null ? null : { ...excluded, ratePerProject: rate };
    case 'FIXED_PLUS_PER_PROJECT':
      return fixed && rate !== null ? { ...fixed, ratePerProject: rate } : null;
    case 'PER_UNIT':
      return unitTerms(request.units, card.tiers);
    case 'MANUAL':
      return request.manualAmount == null
        ? { problem: 'MANUAL_AMOUNT_REQUIRED' }
        : {
            ...excluded,
            ratePerProject: financeDecimal(request.manualAmount).toFixed(2),
          };
    case 'COMMISSION':
      // Комиссия с продаж — не стоимость роли в проекте
      return null;
  }
}
function unitTerms(
  units: string | null | undefined,
  tiers: readonly RateTier[],
): Terms | { problem: CalculationProblemCode } {
  const volume = units == null ? null : financeDecimal(units);
  if (!volume || volume.lte(0)) return { problem: 'UNITS_REQUIRED' };
  const tier = tiers.find(
    (t) =>
      (t.fromInclusive ? volume.gte(t.fromVolume) : volume.gt(t.fromVolume)) &&
      (t.toVolume === null ||
        (t.toInclusive ? volume.lte(t.toVolume) : volume.lt(t.toVolume))),
  );
  if (!tier) return { problem: 'TIER_MISSING' };
  return { ...excluded, ratePerProject: volume.times(tier.rate).toFixed(2) };
}
function inputProblems(input: ProjectCalculationInput): CalculationProblem[] {
  const problems: CalculationProblem[] = [];
  if (input.price == null || financeDecimal(input.price).lte(0))
    problems.push({ code: 'PRICE_REQUIRED' });
  if (input.servicesCount === 0) problems.push({ code: 'SERVICES_REQUIRED' });
  if (!input.resources.some((r) => r.participates))
    problems.push({ code: 'TEAM_REQUIRED' });
  const profile = input.profile;
  if (!profile) problems.push({ code: 'PARAMETERS_MISSING' });
  else if (
    profile.plannedProjectsCount <= 0 ||
    financeDecimal(profile.avgAgencyCheck).lte(0)
  )
    problems.push({ code: 'PLANNED_REVENUE_INVALID' });
  return problems;
}
/** Строки ФОТ: каждый ресурс из нескольких одинаковых — отдельная строка. */
function resolveLines(input: ProjectCalculationInput) {
  const problems: CalculationProblem[] = [];
  const roles: (EconomicsRoleInput & {
    projectRoleId: string;
    scheme: RateScheme | null;
  })[] = [];
  for (const request of input.resources) {
    const { projectRoleId } = request;
    const resolved = resourceTerms(
      request,
      input.ratesByRole.get(projectRoleId) ?? [],
    );
    if ('problem' in resolved) {
      problems.push({ code: resolved.problem, projectRoleId });
      continue;
    }
    for (let i = 0; i < request.quantity; i += 1)
      roles.push({
        participates: request.participates,
        ...resolved.terms,
        projectRoleId,
        scheme: resolved.scheme,
      });
  }
  // Доли окладов — та же формула Excel (E, G), без цены и профиля.
  const shares = economicsFormula({
    checkAmount: ZERO,
    taxRate: ZERO,
    plannedProjectsCount: '1',
    avgAgencyCheck: '1',
    adminExpensesTotal: ZERO,
    roles,
  }).lines;
  const lines: CalculationLine[] = roles.map((role, i) => ({
    ...role,
    fixedShare: shares[i]?.fixedShare ?? ZERO,
    lineTotal: shares[i]?.lineTotal ?? ZERO,
  }));
  return { problems, lines };
}

/**
 * Калькулятор проекта: формула Excel «Юнит-экономика» (economicsFormula) и производные
 * показатели ТЗ. Статьи F, T, A округляются до 2 знаков half-up, остальные выводятся из
 * округлённых: P − C = M без расхождения в копейку.
 */
export function calculateProject(
  input: ProjectCalculationInput,
): ProjectCalculation {
  const { problems: lineProblems, lines } = resolveLines(input);
  const problems = [...inputProblems(input), ...lineProblems];
  const { price, profile } = input;
  if (problems.length > 0 || price == null || !profile)
    return {
      complete: false,
      problems,
      negativeMargin: false,
      lines,
      totals: null,
    };
  const totals = totalsOf(financeDecimal(price), profile, lines);
  return {
    complete: true,
    problems,
    negativeMargin: totals.margin.startsWith('-'),
    lines,
    totals,
  };
}
function totalsOf(
  price: InstanceType<typeof MoneyDecimal>,
  profile: FinancialProfile,
  lines: readonly CalculationLine[],
): CalculationTotals {
  const result = economicsFormula({
    checkAmount: price.toString(),
    taxRate: profile.taxRate,
    plannedProjectsCount: String(profile.plannedProjectsCount),
    avgAgencyCheck: profile.avgAgencyCheck,
    adminExpensesTotal: profile.adminExpensesTotal,
    roles: lines,
  });
  const fot = new MoneyDecimal(result.fotTotal);
  const tax = new MoneyDecimal(result.taxAmount);
  const cost = fot.plus(tax).plus(result.adminShare);
  const margin = price.minus(cost);
  const ratio = margin.div(price);
  const denominator = new MoneyDecimal(1)
    .minus(profile.taxRate)
    .minus(
      new MoneyDecimal(profile.adminExpensesTotal).div(result.plannedRevenue),
    );
  const exactFot = lines.reduce(
    (sum, line) => sum.plus(line.lineTotal),
    new MoneyDecimal(0),
  );
  return {
    price: price.toFixed(2),
    plannedRevenue: result.plannedRevenue,
    fotTotal: result.fotTotal,
    taxAmount: result.taxAmount,
    marginBeforeAdmin: price.minus(fot).minus(tax).toFixed(2),
    adminShare: result.adminShare,
    costTotal: cost.toFixed(2),
    margin: margin.toFixed(2),
    marginRatio: ratio.toFixed(10),
    marginPct: ratio.times(100).toFixed(2),
    breakEvenPrice: denominator.gt(0)
      ? exactFot.div(denominator).toFixed(2)
      : null,
    formulaVersion: result.formulaVersion,
  };
}
