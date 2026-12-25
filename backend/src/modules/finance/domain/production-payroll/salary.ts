import { addDays } from '../../../../platform/time/business-date';
import { MoneyDecimal } from '../../../../platform/money/money';
import { monthKey } from '../accruals/accrual-line';
import { financeDecimal } from '../economics-formula';
import { when } from '../payroll-components';
import type { PartialMonthSalary, PayrollRules } from '../payroll-rules';
import { overlap } from './month-calendar';
import { settledLine, type MonthScope } from './payroll-line';
import {
  shareFactor,
  shareOf,
  type RateShare,
  type ShareProblem,
} from './rate-share';
import type {
  DateRange,
  PayrollLine,
  SalaryPeriod,
  SalarySource,
} from './types';

export type PartialReason = 'HIRE' | 'DISMISSAL' | 'CHANGE';
const RULE: Record<PartialReason, (rules: PayrollRules) => PartialMonthSalary> =
  {
    HIRE: (rules) => rules.salaryHireMonth,
    DISMISSAL: (rules) => rules.salaryDismissalMonth,
    CHANGE: (rules) => rules.salaryChangeMonth,
  };

interface SalaryPart extends DateRange {
  readonly term: SalaryPeriod;
}

/**
 * Оклад сотрудника за месяц (ТЗ 3.2 §3): одна строка, сколько бы ролей и направлений у него ни
 * было. Неполный месяц считается по рабочим дням или ждёт сумму финансиста — как настроено.
 */
export function salaryLine(
  source: SalarySource,
  { month, last, calendar }: MonthScope,
): PayrollLine | null {
  const whole = { from: month, to: last };
  const parts = salaryParts(source.terms, whole).map((part) => ({
    ...part,
    share: shareOf(calendar, source.rules.monthlyRateCalendar, part, whole),
  }));
  const latest = parts.at(-1)?.term;
  if (!latest) return null;
  const reasons = partialReasons(parts, whole);
  const manual = reasons.some(
    (reason) => RULE[reason](source.rules) === 'MANUAL',
  );
  return settledLine(
    { employeeId: source.employeeId, paymentTermId: latest.id },
    {
      kind: 'SALARY',
      idempotencyKey: `salary:${source.employeeId}:${monthKey(month)}`,
      accrualMonth: month,
      currency: latest.currency,
    },
    [
      ...when(
        parts.some(({ term }) => term.fixedAmount === null),
        'RATE_NOT_AGREED',
      ),
      ...when(
        !source.isActive && latest.validTo === null,
        'SALARY_END_NOT_SET',
      ),
      ...when(
        parts.some(({ term }) => term.currency !== latest.currency),
        'TERMS_CHANGED_IN_MONTH',
      ),
      ...when(manual && !source.entered, 'SALARY_PARTIAL_MONTH'),
      ...(manual
        ? []
        : parts.flatMap(({ share }) =>
            typeof share === 'string' ? [share] : [],
          )),
    ],
    () =>
      manual && source.entered
        ? financeDecimal(source.entered.amount)
        : workedSalary(parts),
    {
      breakdown: {
        formula: manual
          ? 'entered'
          : reasons.length
            ? 'Σ fixedAmount × workingDays / monthWorkingDays'
            : 'fixedAmount',
        paymentTermId: latest.id,
        fixedAmount: latest.fixedAmount,
        partialReasons: reasons,
        entered: manual ? source.entered : null,
        parts: parts.map(({ term, from, to, share }) => ({
          paymentTermId: term.id,
          from,
          to,
          fixedAmount: term.fixedAmount,
          ...(typeof share === 'string' ? {} : share),
        })),
      },
    },
  );
}

/** Оклад по рабочим дням: каждая сумма — за свою часть месяца. */
const workedSalary = (
  parts: readonly (SalaryPart & { readonly share: RateShare | ShareProblem })[],
) =>
  parts.reduce(
    (sum, { term, share }) =>
      typeof share === 'string'
        ? sum
        : sum.plus(
            financeDecimal(term.fixedAmount ?? '').times(shareFactor(share)),
          ),
    new MoneyDecimal(0),
  );

/** Части месяца с разной суммой: новая версия с тем же окладом месяц не делит. */
function salaryParts(
  terms: readonly SalaryPeriod[],
  whole: DateRange,
): SalaryPart[] {
  const parts: SalaryPart[] = [];
  for (const term of [...terms].sort((a, b) =>
    a.validFrom < b.validFrom ? -1 : 1,
  )) {
    const own = overlap(
      { from: term.validFrom, to: term.validTo ?? whole.to },
      whole,
    );
    if (!own) continue;
    const previous = parts.at(-1);
    if (
      previous &&
      addDays(previous.to, 1) === own.from &&
      previous.term.fixedAmount === term.fixedAmount &&
      previous.term.currency === term.currency
    )
      parts[parts.length - 1] = { term, from: previous.from, to: own.to };
    else parts.push({ term, ...own });
  }
  return parts;
}

/** Почему месяц неполный: у каждого случая своё правило направления. */
function partialReasons(
  parts: readonly SalaryPart[],
  whole: DateRange,
): PartialReason[] {
  const joints = parts.slice(1).map((part, index) => ({
    before: parts[index]?.to ?? part.from,
    after: part.from,
  }));
  const gap = joints.some(({ before, after }) => addDays(before, 1) < after);
  const reasons: [PartialReason, boolean][] = [
    ['HIRE', gap || (parts[0]?.from ?? whole.from) > whole.from],
    ['DISMISSAL', gap || (parts.at(-1)?.to ?? whole.to) < whole.to],
    [
      'CHANGE',
      joints.some(({ before, after }) => addDays(before, 1) === after),
    ],
  ];
  return reasons.flatMap(([reason, applies]) => (applies ? [reason] : []));
}
