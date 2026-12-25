export type PayrollCalendar = 'WEEKDAYS' | 'PRODUCTION_CALENDAR';
/** WORKING_DAYS — система делит оклад по рабочим дням, MANUAL — сумму вносит финансист. */
export type PartialMonthSalary = 'WORKING_DAYS' | 'MANUAL';
export type PercentCarryover = 'RECALCULATE' | 'FIX_AT_CLOSE';
export type ManualPercentNextPeriod = 'REENTER' | 'CARRY_OVER';

/**
 * Правила зарплаты направления (ADR-35 п. 1): выбор из готовых вариантов, без формул.
 * Новый вариант — новое значение перечисления и новая функция расчёта, а не ветка по коду.
 */
export interface PayrollRules {
  /** По каким дням делится ставка за договорный период. */
  readonly periodRateCalendar: PayrollCalendar;
  /** По каким дням делится ставка за месяц. */
  readonly monthlyRateCalendar: PayrollCalendar;
  readonly salaryHireMonth: PartialMonthSalary;
  readonly salaryDismissalMonth: PartialMonthSalary;
  /** Оклад изменился внутри месяца. */
  readonly salaryChangeMonth: PartialMonthSalary;
  /** Остаток, который зависит от ещё неизвестного процента. */
  readonly percentCarryover: PercentCarryover;
  readonly manualPercentNextPeriod: ManualPercentNextPeriod;
  /** Можно ли утвердить ведомость, в которой есть своя строка. */
  readonly statementSelfApproval: boolean;
}

/** Действуют, пока у направления нет опубликованной версии. */
export const INITIAL_PAYROLL_RULES: PayrollRules = {
  periodRateCalendar: 'WEEKDAYS',
  monthlyRateCalendar: 'PRODUCTION_CALENDAR',
  salaryHireMonth: 'WORKING_DAYS',
  salaryDismissalMonth: 'WORKING_DAYS',
  salaryChangeMonth: 'WORKING_DAYS',
  percentCarryover: 'RECALCULATE',
  manualPercentNextPeriod: 'REENTER',
  statementSelfApproval: true,
};

/** Только поля правил: запись БД и тело запроса несут и другие данные. */
export function pickPayrollRules(source: PayrollRules): PayrollRules {
  return {
    periodRateCalendar: source.periodRateCalendar,
    monthlyRateCalendar: source.monthlyRateCalendar,
    salaryHireMonth: source.salaryHireMonth,
    salaryDismissalMonth: source.salaryDismissalMonth,
    salaryChangeMonth: source.salaryChangeMonth,
    percentCarryover: source.percentCarryover,
    manualPercentNextPeriod: source.manualPercentNextPeriod,
    statementSelfApproval: source.statementSelfApproval,
  };
}
