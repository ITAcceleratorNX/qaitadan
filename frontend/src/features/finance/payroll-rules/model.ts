import { z } from 'zod';
import { requiredText } from '../../../shared/lib/schema';
import type { SelectOption } from '../../../shared/ui/Select';
import { formatMonth } from '../../accruals/format';
import type { EnumName } from '../../references/ReferencesContext';
import type { PayrollRules } from './api';

type ChoiceRule = Exclude<keyof PayrollRules, 'statementSelfApproval'>;

/** Правила-выборы в порядке экрана; варианты и подписи приходят из справочника API. */
export const CHOICE_RULES: readonly {
  readonly name: ChoiceRule;
  readonly values: EnumName;
  readonly label: string;
}[] = [
  {
    name: 'periodRateCalendar',
    values: 'payrollCalendar',
    label: 'Дни ставки за договорный период',
  },
  {
    name: 'monthlyRateCalendar',
    values: 'payrollCalendar',
    label: 'Дни ставки за месяц',
  },
  {
    name: 'salaryHireMonth',
    values: 'partialMonthSalary',
    label: 'Оклад в месяц приёма',
  },
  {
    name: 'salaryDismissalMonth',
    values: 'partialMonthSalary',
    label: 'Оклад в месяц увольнения',
  },
  {
    name: 'salaryChangeMonth',
    values: 'partialMonthSalary',
    label: 'Оклад изменился внутри месяца',
  },
  {
    name: 'percentCarryover',
    values: 'percentCarryover',
    label: 'Остаток, если процент ещё не известен',
  },
  {
    name: 'manualPercentNextPeriod',
    values: 'manualPercentNextPeriod',
    label: 'Ручной процент в новом договорном периоде',
  },
];

export const SELF_APPROVAL_LABEL = 'Утверждение ведомости со своей строкой';

export type RuleRow = { label: string; value: string };

/** Правила для экрана: подпись правила и подпись выбранного варианта. */
export function ruleRows(
  rules: PayrollRules,
  label: (name: EnumName, code: string) => string,
): RuleRow[] {
  return [
    ...CHOICE_RULES.map((rule) => ({
      label: rule.label,
      value: label(rule.values, rules[rule.name]),
    })),
    {
      label: SELF_APPROVAL_LABEL,
      value: rules.statementSelfApproval ? 'Разрешено' : 'Запрещено',
    },
  ];
}

export type RuleChange = RuleRow & { before: string };

/** Что изменит черновик; порядок строк у обоих наборов одинаковый. */
export function changedRules(before: RuleRow[], after: RuleRow[]) {
  return after.flatMap((row, index): RuleChange[] => {
    const previous = before[index]?.value ?? '';
    return previous === row.value ? [] : [{ ...row, before: previous }];
  });
}

const MONTHS_AHEAD = 12;
/** Пока ни один месяц не подтверждён, предлагаются и два прошедших. */
const MONTHS_BACK = 2;

function shiftMonth(month: string, count: number) {
  const date = new Date(`${month}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 10);
}

/** Месяцы, с которых можно начать версию: подтверждённые и закрытые не предлагаются. */
export function startMonths(
  current: string,
  earliest: string | null,
): SelectOption[] {
  const from = earliest ?? shiftMonth(current, -MONTHS_BACK);
  const until = shiftMonth(from > current ? from : current, MONTHS_AHEAD);
  const months: SelectOption[] = [];
  for (let month = from; month <= until; month = shiftMonth(month, 1))
    months.push({ value: month, label: formatMonth(month) });
  return months;
}

/** Нужный месяц, а если он уже закрыт — первый доступный. */
export const initialMonth = (months: SelectOption[], wanted: string) =>
  months.some((month) => month.value === wanted)
    ? wanted
    : (months[0]?.value ?? '');

const calendar = z.enum(['WEEKDAYS', 'PRODUCTION_CALENDAR']);
const partialMonth = z.enum(['WORKING_DAYS', 'MANUAL']);

export const rulesSchema = z.object({
  effectiveMonth: z.string().min(1, 'Выберите месяц'),
  rules: z.object({
    periodRateCalendar: calendar,
    monthlyRateCalendar: calendar,
    salaryHireMonth: partialMonth,
    salaryDismissalMonth: partialMonth,
    salaryChangeMonth: partialMonth,
    percentCarryover: z.enum(['RECALCULATE', 'FIX_AT_CLOSE']),
    manualPercentNextPeriod: z.enum(['REENTER', 'CARRY_OVER']),
    statementSelfApproval: z.boolean(),
  }),
  reason: requiredText(1000),
});
export type RulesForm = z.infer<typeof rulesSchema>;
