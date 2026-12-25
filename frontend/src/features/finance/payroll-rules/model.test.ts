import type { PayrollRules } from './api';
import { changedRules, initialMonth, ruleRows, startMonths } from './model';

const RULES: PayrollRules = {
  periodRateCalendar: 'WEEKDAYS',
  monthlyRateCalendar: 'PRODUCTION_CALENDAR',
  salaryHireMonth: 'WORKING_DAYS',
  salaryDismissalMonth: 'WORKING_DAYS',
  salaryChangeMonth: 'WORKING_DAYS',
  percentCarryover: 'RECALCULATE',
  manualPercentNextPeriod: 'REENTER',
  statementSelfApproval: true,
};
const code = (_name: string, value: string) => value;
const values = (months: { value: string }[]) => months.map((m) => m.value);

describe('правила зарплаты: модель экрана', () => {
  it('месяцы начала — после подтверждённых и на год вперёд', () => {
    const months = values(startMonths('2026-12-01', '2027-01-01'));
    expect(months[0]).toBe('2027-01-01');
    expect(months.at(-1)).toBe('2028-01-01');
  });

  it('пока месяцы не подтверждали, доступны и два прошедших', () => {
    const months = values(startMonths('2026-12-01', null));
    expect(months.slice(0, 3)).toEqual([
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
    ]);
    expect(months.at(-1)).toBe('2027-12-01');
  });

  it('предлагает открытый на экране месяц, а закрытый заменяет первым доступным', () => {
    const months = startMonths('2026-12-01', '2027-01-01');
    expect(initialMonth(months, '2027-04-01')).toBe('2027-04-01');
    expect(initialMonth(months, '2026-12-01')).toBe('2027-01-01');
  });

  it('показывает только изменённые правила и прежнее значение', () => {
    const next = {
      ...RULES,
      salaryHireMonth: 'MANUAL',
      statementSelfApproval: false,
    } as const;
    expect(changedRules(ruleRows(RULES, code), ruleRows(next, code))).toEqual([
      {
        label: 'Оклад в месяц приёма',
        value: 'MANUAL',
        before: 'WORKING_DAYS',
      },
      {
        label: 'Утверждение ведомости со своей строкой',
        value: 'Запрещено',
        before: 'Разрешено',
      },
    ]);
    expect(changedRules(ruleRows(RULES, code), ruleRows(RULES, code))).toEqual(
      [],
    );
  });
});
