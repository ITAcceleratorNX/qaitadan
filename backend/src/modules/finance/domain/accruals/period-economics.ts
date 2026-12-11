import { MoneyDecimal } from '../../../../platform/money/money';
import {
  addDays,
  addMonths,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { lineAmount, monthKey } from './accrual-line';
import {
  actualEconomics,
  type ActualEconomics,
  type ActualEconomicsInput,
} from './actual-economics';

/** План периода: зафиксированный расчёт, из которого сделана версия договора (ADR-29 D7). */
export interface PeriodPlan {
  readonly calculationId: string;
  readonly checkAmount: string;
  readonly fotTotal: string;
  readonly taxAmount: string;
  readonly adminShare: string;
  readonly margin: string;
  readonly marginPct: string | null;
  readonly profile: NonNullable<ActualEconomicsInput['profile']>;
}

/** Строка начисления, относящаяся к периоду или к окладу участника. */
export interface EconomicsLine {
  readonly employeeId: string;
  readonly kind: string;
  readonly status: string;
  readonly accrualMonth: BusinessDate;
  readonly amountKzt: string | null;
  /** Плановое число проектов из снимка условий оклада. */
  readonly plannedProjects: number | null;
}

export interface PeriodEconomicsSource {
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
  /** Договорный чек периода в KZT; null — суммы нет или нет курса. */
  readonly checkKzt: string | null;
  readonly plan: PeriodPlan | null;
  /** Проектные, сдельные строки и корректировки с `project_period_id` периода. */
  readonly lines: readonly EconomicsLine[];
  /** Подтверждённые назначения проекта: `validTo` не включается. */
  readonly assignments: readonly {
    readonly employeeId: string;
    readonly validFrom: BusinessDate;
    readonly validTo: BusinessDate | null;
  }[];
  /** Строки окладов участников за месяцы периода. */
  readonly salaries: readonly EconomicsLine[];
}

export interface SalaryShare {
  readonly employeeId: string;
  readonly month: BusinessDate;
  readonly salaryKzt: string;
  readonly plannedProjects: number | null;
}

export interface PeriodEconomics {
  readonly plan: PeriodPlan | null;
  readonly checkKzt: string | null;
  readonly actual: ActualEconomics;
  /** Факт − план; только когда посчитаны оба. */
  readonly deviation: {
    readonly fotTotal: string;
    readonly margin: string;
  } | null;
  readonly salaryShares: readonly SalaryShare[];
}

const PERIOD_KINDS = new Set(['PROJECT_RATE', 'PER_UNIT', 'ADJUSTMENT']);

/** Месяцы (1-е числа), в которых участник был в проекте в пределах периода. */
export function participationMonths(
  startsOn: BusinessDate,
  endsOn: BusinessDate,
  validFrom: BusinessDate,
  validTo: BusinessDate | null,
): BusinessDate[] {
  const from = validFrom > startsOn ? validFrom : startsOn;
  // endsOn включается, validTo — нет: обе границы приводятся к «до, не включая»
  const afterEnd = addDays(endsOn, 1);
  const until = validTo !== null && validTo < afterEnd ? validTo : afterEnd;
  const months: BusinessDate[] = [];
  if (from >= until) return months;
  for (let month = `${monthKey(from)}-01`; month < until;) {
    months.push(month);
    month = addMonths(month, 1);
  }
  return months;
}

/**
 * План и расчётный факт договорного периода (ADR-29 D7). Оклад распределяется на проект
 * за каждый месяц участия: оклад / плановое число проектов из снимка условий. Неполные
 * данные — не модельная маржа, а причины.
 */
export function periodEconomics(
  source: PeriodEconomicsSource,
): PeriodEconomics {
  const shareKeys = new Set(
    source.assignments.flatMap((assignment) =>
      participationMonths(
        source.startsOn,
        source.endsOn,
        assignment.validFrom,
        assignment.validTo,
      ).map((month) => `${assignment.employeeId}:${month}`),
    ),
  );
  const salaries = source.salaries.filter((line) =>
    shareKeys.has(`${line.employeeId}:${line.accrualMonth}`),
  );
  const salaryShares = salaries.flatMap((line) =>
    line.amountKzt === null || line.status === 'CANCELLED'
      ? []
      : [
          {
            employeeId: line.employeeId,
            month: line.accrualMonth,
            salaryKzt: line.amountKzt,
            plannedProjects: line.plannedProjects,
          },
        ],
  );
  const lines = source.lines.filter(
    (line) => PERIOD_KINDS.has(line.kind) && line.status !== 'CANCELLED',
  );
  const actual = actualEconomics({
    checkAmount: source.checkKzt,
    profile: source.plan?.profile ?? null,
    lines: lines.flatMap((line) =>
      line.amountKzt !== null &&
      (line.status === 'APPROVED' || line.status === 'DRAFT')
        ? [{ amountKzt: line.amountKzt, status: line.status }]
        : [],
    ),
    salaryShares,
    hasLinesNeedingReview: [...lines, ...salaries].some(
      (line) => line.status === 'NEEDS_REVIEW',
    ),
  });
  const plan = source.plan;
  return {
    plan,
    checkKzt: source.checkKzt,
    actual,
    deviation:
      plan && actual.status === 'CALCULATED'
        ? {
            fotTotal: lineAmount(
              new MoneyDecimal(actual.fotTotal).minus(plan.fotTotal),
            ),
            margin: lineAmount(
              new MoneyDecimal(actual.margin).minus(plan.margin),
            ),
          }
        : null,
    salaryShares,
  };
}
