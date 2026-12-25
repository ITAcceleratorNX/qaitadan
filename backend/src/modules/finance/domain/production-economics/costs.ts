import type Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import {
  addDays,
  addMonths,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';

/** Почему затраты периода неполны: причина вместо подставленной суммы (ТЗ 3.4 §3–5). */
export type ProductionCostGap =
  | 'LINES_NEED_REVIEW'
  | 'MONTH_NOT_CALCULATED'
  | 'SALARY_BASE_MISSING'
  | 'SALARY_SPLIT_RULE_MISSING'
  | 'ADMIN_SALARY_SPLIT_MISSING'
  | 'PERIOD_UNKNOWN'
  | 'ADJUSTMENT_PERIOD_AMBIGUOUS'
  | 'COSTS_MISSING';

/** ФОТ сотрудников и подряд — разные статьи одной стоимости команды. */
export type CostArticle = 'FOT' | 'CONTRACTORS';
export const COST_COMPONENTS = [
  'SALARY',
  'PROJECT_RATE',
  'PER_UNIT',
  'MANUAL',
  'ADJUSTMENT',
  'BONUS',
  'COMMISSION',
] as const;
export type CostComponent = (typeof COST_COMPONENTS)[number];

/**
 * Почему строка показана, но в расходы периода не вошла: оклад делят два периода месяца;
 * оклад уже в административных расходах; правила для премий и комиссий нет; период
 * неизвестен.
 */
export type CostExclusion =
  | 'SHARED_MONTH'
  | 'ADMIN_EXPENSES'
  | 'ADMIN_SPLIT_MISSING'
  | 'BONUS_RULE_MISSING'
  | 'PERIOD_UNKNOWN';

export interface ProductionCostProblem {
  readonly code: ProductionCostGap;
  /** Нет — пропуск касается обеих статей */
  readonly article?: CostArticle;
  readonly month?: BusinessDate;
  readonly employeeId?: string;
  readonly assignmentId?: string;
  /** Код блокера начисления */
  readonly issue?: string;
}

export interface CostSpan {
  readonly id: string;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
}

/** Отрезок договора, за который начислена проектная ставка месяца. */
export interface CostSlice {
  readonly from: BusinessDate;
  readonly to: BusinessDate;
  readonly workingDays: number;
  readonly sliceWorkingDays: number;
}

/** Исходная часть 3.2: одна действующая сумма со своим ID, версией и статусом. */
export interface StoredCost {
  readonly id: string;
  readonly version: number;
  readonly kind: CostComponent;
  readonly status: 'DRAFT' | 'NEEDS_REVIEW' | 'APPROVED';
  readonly employeeId: string;
  /** Внешний исполнитель или организация из реестра: подряд, а не ФОТ */
  readonly contractor: boolean;
  readonly periodId: string | null;
  readonly assignmentId: string | null;
  readonly acceptanceId: string | null;
  /** Расчётный месяц строки */
  readonly month: BusinessDate;
  readonly amount: string | null;
  readonly blockerCode: string | null;
  /** Норматив проектов из закреплённой версии условий оклада */
  readonly plannedProjects: number | null;
  readonly slices: readonly CostSlice[];
  /** Исходная часть поправки: её месяц — месяц работы */
  readonly adjusts: Pick<
    StoredCost,
    'id' | 'kind' | 'month' | 'slices' | 'periodId'
  > | null;
  /** Когда строка появилась и когда её последний раз пересчитали, ISO */
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CostAssignment {
  readonly id: string;
  readonly employeeId: string;
  readonly contractor: boolean;
  readonly roleId: string;
  readonly validFrom: BusinessDate;
  /** Первый день без назначения; null — бессрочно */
  readonly validTo: BusinessDate | null;
}

/** Строка, которой в месяце ещё нет, хотя назначение и условия уже есть. */
export interface MissingCost {
  readonly kind: 'SALARY' | 'PROJECT_RATE';
  readonly month: BusinessDate;
  readonly employeeId: string;
  readonly assignmentId: string | null;
}

/** Всё о затратах одного проекта; что относится к периоду, отбирает домен. */
export interface ProjectCostData {
  readonly periods: readonly CostSpan[];
  readonly assignments: readonly CostAssignment[];
  /** Строки с привязкой к проекту, кроме отменённых */
  readonly costs: readonly StoredCost[];
  /** Оклады участников проекта: общие для всех их проектов */
  readonly salaries: readonly StoredCost[];
  readonly missing: readonly MissingCost[];
  /** Месячная сумма сотрудника в административных расходах профиля периода */
  readonly adminSalaries: ReadonlyMap<string, string>;
}

export interface ProductionCostLine {
  readonly accrualId: string;
  readonly version: number;
  readonly component: CostComponent;
  readonly article: CostArticle;
  readonly employeeId: string;
  readonly assignmentId: string | null;
  readonly roleId: string | null;
  readonly acceptanceId: string | null;
  /** Месяц работы; у поправки — месяц исходной части */
  readonly month: BusinessDate;
  /** Месяц, в котором строка начислена */
  readonly registeredMonth: BusinessDate;
  readonly registeredAt: string;
  readonly adjustsAccrualId: string | null;
  /** Точная сумма периода со знаком */
  readonly amount: string;
  /** Сумма исходной строки целиком */
  readonly sourceAmount: string;
  readonly confirmed: boolean;
  /** null — вошла в расходы */
  readonly exclusion: CostExclusion | null;
  readonly plannedProjects: number | null;
}

export interface ProductionCosts {
  readonly lines: readonly ProductionCostLine[];
  readonly problems: readonly ProductionCostProblem[];
}

const monthEnd = (month: BusinessDate) => addDays(addMonths(month, 1), -1);
const articleOf = (c: { readonly contractor: boolean }): CostArticle =>
  c.contractor ? 'CONTRACTORS' : 'FOT';

export function periodMonths(period: Pick<CostSpan, 'startsOn' | 'endsOn'>) {
  const months: BusinessDate[] = [];
  for (
    let month = firstDayOfMonth(period.startsOn);
    month <= period.endsOn;
    month = addMonths(month, 1)
  )
    months.push(month);
  return months;
}

/** Участвовал ли сотрудник в периоде хотя бы день этого месяца. */
export function participates(
  a: Pick<CostAssignment, 'validFrom' | 'validTo'>,
  period: Pick<CostSpan, 'startsOn' | 'endsOn'>,
  month: BusinessDate,
) {
  const start = [a.validFrom, period.startsOn, month].sort().at(-1) ?? month;
  const last = a.validTo === null ? null : addDays(a.validTo, -1);
  const end =
    [period.endsOn, monthEnd(month), ...(last ? [last] : [])].sort()[0] ??
    month;
  return start <= end;
}

/**
 * Затраты договорного периода Production (ТЗ 3.4 §3, §5): готовые суммы начислений 3.2 без
 * повторного применения ставок. Доля оклада — одна на сотрудника, проект и месяц. Каждая
 * строка входит один раз: перенос выплаты в другой месяц расход не меняет.
 */
export function productionCosts(
  period: CostSpan,
  data: ProjectCostData,
): ProductionCosts {
  const parts = [
    ...data.costs.map((cost) => projectCost(period, cost, data)),
    ...periodMonths(period).map((month) => salaryShares(period, month, data)),
  ];
  const lines = parts.flatMap((p) => p.lines);
  const problems = unique([
    ...parts.flatMap((p) => p.problems),
    ...missingCosts(period, data),
  ]);
  // Ни одной строки и ни одной причины — данных нет; подтверждённый 0 ₸ — это строка с 0
  return lines.length === 0 && problems.length === 0
    ? { lines, problems: [{ code: 'COSTS_MISSING' }] }
    : { lines, problems };
}

const isBonus = (kind: CostComponent | undefined) =>
  kind === 'BONUS' || kind === 'COMMISSION';

function projectCost(
  period: CostSpan,
  cost: StoredCost,
  data: ProjectCostData,
): ProductionCosts {
  const none = { lines: [], problems: [] };
  const share = periodShare(cost.adjusts ?? cost, data.periods);
  const workMonth = cost.adjusts?.month ?? cost.month;
  const ref = {
    article: articleOf(cost),
    month: workMonth,
    employeeId: cost.employeeId,
    ...(cost.assignmentId && { assignmentId: cost.assignmentId }),
  };
  const line = (
    amount: string,
    exclusion: CostExclusion | null,
  ): ProductionCostLine => ({
    accrualId: cost.id,
    version: cost.version,
    component: cost.kind,
    article: ref.article,
    employeeId: cost.employeeId,
    assignmentId: cost.assignmentId,
    roleId:
      data.assignments.find((a) => a.id === cost.assignmentId)?.roleId ?? null,
    acceptanceId: cost.acceptanceId,
    month: workMonth,
    registeredMonth: cost.month,
    registeredAt: cost.createdAt,
    adjustsAccrualId: cost.adjusts?.id ?? null,
    amount,
    sourceAmount: cost.amount ?? '0',
    confirmed: cost.status === 'APPROVED',
    exclusion,
    plannedProjects: null,
  });
  // Премии и комиссии: как их учитывать, не утверждено — показываем, но не складываем
  const bonus = isBonus(cost.kind) || isBonus(cost.adjusts?.kind);
  if (share.size === 0) {
    if (!candidates(workMonth, data.periods).includes(period.id)) return none;
    return {
      lines:
        cost.amount === null
          ? []
          : [
              line(
                cost.amount,
                bonus ? 'BONUS_RULE_MISSING' : 'PERIOD_UNKNOWN',
              ),
            ],
      problems: bonus ? [] : [{ code: 'PERIOD_UNKNOWN', ...ref }],
    };
  }
  const own = share.get(period.id);
  if (!own) return none;
  if (cost.status === 'NEEDS_REVIEW' || cost.amount === null)
    return bonus
      ? none
      : {
          lines: [],
          problems: [
            {
              code: 'LINES_NEED_REVIEW',
              ...ref,
              ...(cost.blockerCode && { issue: cost.blockerCode }),
            },
          ],
        };
  if (bonus)
    return { lines: [line(cost.amount, 'BONUS_RULE_MISSING')], problems: [] };
  if (cost.adjusts && share.size > 1)
    return {
      lines: [line(cost.amount, 'PERIOD_UNKNOWN')],
      problems: [{ code: 'ADJUSTMENT_PERIOD_AMBIGUOUS', ...ref }],
    };
  return {
    lines: [line(own.times(cost.amount).toString(), null)],
    problems: [],
  };
}

/**
 * Какие периоды оплачивает строка. Проектная ставка месяца одна, даже если в нём
 * закончился один период и начался следующий: её отрезки сохранены в самом расчёте, по ним
 * готовая сумма и делится. Пусто — период неизвестен.
 */
function periodShare(
  cost: Pick<StoredCost, 'slices' | 'periodId'>,
  periods: readonly CostSpan[],
): ReadonlyMap<string, Decimal> {
  const whole = new Map<string, Decimal>(
    cost.periodId ? [[cost.periodId, new MoneyDecimal(1)]] : [],
  );
  const placed = cost.slices.flatMap((s) => {
    const period = periods.find(
      (p) => p.startsOn <= s.from && p.endsOn >= s.to,
    );
    return period && s.sliceWorkingDays > 0
      ? [
          {
            id: period.id,
            weight: new MoneyDecimal(s.workingDays).div(s.sliceWorkingDays),
          },
        ]
      : [];
  });
  // Даты периода изменились после расчёта: верим привязке самой строки
  if (placed.length === 0 || placed.length < cost.slices.length) return whole;
  const total = placed.reduce<Decimal>(
    (s, p) => s.plus(p.weight),
    new MoneyDecimal(0),
  );
  if (total.lte(0)) return whole;
  const result = new Map<string, Decimal>();
  for (const { id, weight } of placed)
    result.set(id, (result.get(id) ?? new MoneyDecimal(0)).plus(weight));
  if (result.size === 1)
    return new Map([...result.keys()].map((id) => [id, new MoneyDecimal(1)]));
  return new Map([...result].map(([id, w]) => [id, w.div(total)]));
}

/** Периоды, которых могла бы касаться строка без периода. */
function candidates(month: BusinessDate, periods: readonly CostSpan[]) {
  const inMonth = periods.filter(
    (p) => p.startsOn <= monthEnd(month) && p.endsOn >= month,
  );
  const before = periods
    .filter((p) => p.startsOn <= monthEnd(month))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .slice(-1);
  const found = inMonth.length ? inMonth : before;
  return (found.length ? found : periods).map((p) => p.id);
}

function salaryShares(
  period: CostSpan,
  month: BusinessDate,
  data: ProjectCostData,
): ProductionCosts {
  const lines: ProductionCostLine[] = [];
  const problems: ProductionCostProblem[] = [];
  const team = data.assignments
    .filter((a) => participates(a, period, month))
    .sort(
      (a, b) =>
        a.validFrom.localeCompare(b.validFrom) || a.id.localeCompare(b.id),
    );
  for (const cost of data.salaries) {
    if (cost.month !== month) continue;
    // Вторая роль или второе назначение ещё одну долю не создают
    const assignment = team.find((a) => a.employeeId === cost.employeeId);
    if (!assignment) continue;
    const article = articleOf(cost);
    const ref = { article, month, employeeId: cost.employeeId };
    if (cost.status === 'NEEDS_REVIEW' || cost.amount === null) {
      problems.push({
        code: 'LINES_NEED_REVIEW',
        ...ref,
        ...(cost.blockerCode && { issue: cost.blockerCode }),
      });
      continue;
    }
    const inAdmin = data.adminSalaries.get(cost.employeeId);
    const covered = inAdmin && new MoneyDecimal(inAdmin).gte(cost.amount);
    if (!covered && !cost.plannedProjects) {
      problems.push({ code: 'SALARY_BASE_MISSING', ...ref });
      continue;
    }
    const shared =
      data.periods.filter((p) =>
        data.assignments.some(
          (a) => a.employeeId === cost.employeeId && participates(a, p, month),
        ),
      ).length > 1;
    const exclusion = covered
      ? 'ADMIN_EXPENSES'
      : inAdmin
        ? 'ADMIN_SPLIT_MISSING'
        : shared
          ? 'SHARED_MONTH'
          : null;
    if (exclusion === 'ADMIN_SPLIT_MISSING')
      problems.push({ code: 'ADMIN_SALARY_SPLIT_MISSING', ...ref });
    if (exclusion === 'SHARED_MONTH')
      problems.push({ code: 'SALARY_SPLIT_RULE_MISSING', ...ref });
    lines.push({
      accrualId: cost.id,
      version: cost.version,
      component: 'SALARY',
      article,
      employeeId: cost.employeeId,
      assignmentId: assignment.id,
      roleId: assignment.roleId,
      acceptanceId: null,
      month,
      registeredMonth: month,
      registeredAt: cost.createdAt,
      adjustsAccrualId: null,
      amount: covered
        ? cost.amount
        : new MoneyDecimal(cost.amount)
            .div(cost.plannedProjects ?? 1)
            .toString(),
      sourceAmount: cost.amount,
      confirmed: cost.status === 'APPROVED',
      exclusion,
      plannedProjects: cost.plannedProjects,
    });
  }
  return { lines, problems };
}

/** Назначение и условия есть, а начисления месяца нет: расход неизвестен, а не нулевой. */
function missingCosts(
  period: CostSpan,
  data: ProjectCostData,
): ProductionCostProblem[] {
  return data.missing.flatMap((m) => {
    const assignment = data.assignments.find(
      (a) =>
        (m.assignmentId
          ? a.id === m.assignmentId
          : a.employeeId === m.employeeId) && participates(a, period, m.month),
    );
    return assignment
      ? [
          {
            code: 'MONTH_NOT_CALCULATED' as const,
            article: articleOf(assignment),
            month: m.month,
            employeeId: m.employeeId,
            ...(m.assignmentId && { assignmentId: m.assignmentId }),
          },
        ]
      : [];
  });
}

/** Мешает ли пропуск этой статье. */
export const blocks = (
  problem: { readonly code: string; readonly article?: CostArticle },
  article: CostArticle,
) => problem.article === article || problem.code === 'COSTS_MISSING';

function unique(problems: readonly ProductionCostProblem[]) {
  const seen = new Set<string>();
  return problems.filter((p) => {
    const key = JSON.stringify(p);
    return !seen.has(key) && seen.add(key);
  });
}
