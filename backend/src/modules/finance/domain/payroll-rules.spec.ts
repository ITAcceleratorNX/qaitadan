import { enumCodes } from '../../directory';
import { INITIAL_PAYROLL_RULES, pickPayrollRules } from './payroll-rules';

describe('Правила зарплаты', () => {
  it('начальные правила — допустимые значения справочника', () => {
    const rules = INITIAL_PAYROLL_RULES;

    expect(enumCodes('payrollCalendar')).toEqual(
      expect.arrayContaining([
        rules.periodRateCalendar,
        rules.monthlyRateCalendar,
      ]),
    );
    expect(enumCodes('partialMonthSalary')).toEqual(
      expect.arrayContaining([
        rules.salaryHireMonth,
        rules.salaryDismissalMonth,
        rules.salaryChangeMonth,
      ]),
    );
    expect(enumCodes('percentCarryover')).toContain(rules.percentCarryover);
    expect(enumCodes('manualPercentNextPeriod')).toContain(
      rules.manualPercentNextPeriod,
    );
  });

  it('из записи берутся только поля правил', () => {
    const row = { ...INITIAL_PAYROLL_RULES, id: 'row', reason: 'основание' };

    expect(pickPayrollRules(row)).toEqual(INITIAL_PAYROLL_RULES);
  });
});
