import { derivedMonthPlan } from './month-factor';
import { monthWorkingDays, type CalendarMonth } from './work-calendar';

// Февраль 2027: 1-е — понедельник, 20 будних дней; с 15-го — 10 рабочих дней
const FEBRUARY: CalendarMonth = {
  month: '2027-02-01',
  confirmed: true,
  exceptions: [],
};

describe('Производственный календарь и производный план', () => {
  it('считает будни и исключения: праздник в будний день и рабочую субботу', () => {
    expect(monthWorkingDays(FEBRUARY)).toBe(20);
    expect(
      monthWorkingDays({
        ...FEBRUARY,
        exceptions: [
          { day: '2027-02-15', isWorking: false },
          { day: '2027-02-20', isWorking: true },
        ],
      }),
    ).toBe(20);
    expect(
      monthWorkingDays({
        ...FEBRUARY,
        exceptions: [{ day: '2027-02-15', isWorking: false }],
      }),
    ).toBe(19);
  });

  it('ТЗ §6: 10 из 20 рабочих дней — план 20 → 10', () => {
    expect(derivedMonthPlan(20, '0.5000000000')).toEqual({
      raw: '10.0000000000',
      value: 10,
    });
    expect(derivedMonthPlan(20, '0.3500000000').value).toBe(7);
    expect(derivedMonthPlan(3, '0.5000000000')).toEqual({
      raw: '1.5000000000',
      value: 1,
    });
  });
});
