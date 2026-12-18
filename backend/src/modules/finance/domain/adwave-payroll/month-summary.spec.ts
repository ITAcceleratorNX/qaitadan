import { SALARY_TIERS } from '../../../../../test/support/adwave-payroll';
import {
  summarizeMonth,
  teamLeadSalary,
  toTenge,
  type Adjustment,
} from './month-summary';
import type { Part } from './participation';

const absent = (): never => {
  throw new Error('В своде нет сотрудника');
};

const NOV = '2026-11-01';
const DEC = '2026-12-01';

const part = (overrides: Partial<Part>): Part => ({
  assignmentId: 'a',
  employeeId: 'lead',
  roleCode: 'TEAM_LEAD',
  periodId: 'p',
  projectId: 'project',
  periodStartsOn: '2026-11-03',
  month: NOV,
  from: '2026-11-03',
  to: '2026-11-30',
  days: 20,
  periodDays: 22,
  sharePercent: '100',
  fullAmount: '0',
  amount: '0',
  ...overrides,
});

const projects = (count: number) =>
  Array.from({ length: count }, (_, i) => `project-${String(i)}`);

describe('AdWave: свод сотрудника за месяц (ТЗ 2.2 §6)', () => {
  it.each([
    [7, '250000'],
    [8, '330000'],
    [11, '430000'],
    [16, '500000'],
  ])('08: тимлид ведёт %i проектов — оклад %s ₸', (count, amount) => {
    expect(
      teamLeadSalary({
        employeeId: 'lead',
        tiers: SALARY_TIERS,
        projectIds: projects(count),
      }).amount,
    ).toBe(amount);
  });

  it('08: повторы проекта из-за разделения интервалов не увеличивают ступень', () => {
    const ids = [...projects(7), 'project-0', 'project-1'];
    expect(
      teamLeadSalary({
        employeeId: 'lead',
        tiers: SALARY_TIERS,
        projectIds: ids,
      }),
    ).toMatchObject({ amount: '250000', projectIds: projects(7).sort() });
  });

  it('без проектов нижняя ступень не назначается; без шкалы — пропуск', () => {
    expect(
      teamLeadSalary({
        employeeId: 'lead',
        tiers: SALARY_TIERS,
        projectIds: [],
      }),
    ).toMatchObject({ amount: '0', zeroReason: 'NO_PROJECTS' });
    expect(
      teamLeadSalary({ employeeId: 'lead', tiers: null, projectIds: ['x'] })
        .issue,
    ).toEqual({ code: 'SALARY_SCALE_MISSING' });
  });

  it('08: вторая роль того же человека не дублирует оклад', () => {
    const [summary = absent()] = summarizeMonth({
      month: NOV,
      parts: [],
      salaries: [
        { employeeId: 'lead', tiers: SALARY_TIERS, projectIds: projects(5) },
        { employeeId: 'lead', tiers: SALARY_TIERS, projectIds: projects(4) },
      ],
      adjustments: [],
      openingBalances: [],
    });
    expect(summary.salary?.amount).toBe('250000');
    expect(summary.monthTotal).toBe('250000');
  });

  it('исторический пример Л1: 284 932 + 330 000 − 79 415 = 535 517; с остатком октября — 709 064', () => {
    const [summary = absent()] = summarizeMonth({
      month: NOV,
      parts: [
        part({ amount: '284932' }),
        part({ month: DEC, amount: '186393' }),
      ],
      salaries: [
        { employeeId: 'lead', tiers: SALARY_TIERS, projectIds: projects(9) },
      ],
      adjustments: [
        {
          id: 'fine',
          employeeId: 'lead',
          targetMonth: NOV,
          kind: 'PENALTY',
          amount: '79415',
        },
      ],
      openingBalances: [{ employeeId: 'lead', month: NOV, amount: '173547' }],
    });
    expect(toTenge(summary.monthTotal)).toBe('535517');
    expect(toTenge(summary.preliminary)).toBe('709064');
    expect(summary.future).toEqual([{ month: DEC, amount: '186393' }]);
  });

  it('входящий остаток — части прошлых периодов за этот месяц, без повторного включения', () => {
    const [summary = absent()] = summarizeMonth({
      month: DEC,
      parts: [
        part({ month: NOV, amount: '100' }),
        part({ month: DEC, amount: '40' }),
        part({
          periodId: 'q',
          periodStartsOn: '2026-12-02',
          month: DEC,
          amount: '7',
        }),
      ],
      salaries: [],
      adjustments: [],
      openingBalances: [],
    });
    expect(summary).toMatchObject({
      newParts: '7',
      incoming: '40',
      monthTotal: '7',
      preliminary: '47',
    });
  });

  it('10: поправка ноября и перенос на декабрь меняют только своего получателя и месяц', () => {
    const adjustments: Adjustment[] = [
      {
        id: 'n',
        employeeId: 'a',
        targetMonth: NOV,
        kind: 'ADJUSTMENT',
        amount: '-35000',
      },
      {
        id: 'd',
        employeeId: 'a',
        targetMonth: DEC,
        kind: 'ADJUSTMENT',
        amount: '12000',
      },
    ];
    const input = {
      month: NOV,
      parts: [
        part({ employeeId: 'a', amount: '190152' }),
        part({ employeeId: 'a', month: DEC, amount: '87576' }),
        part({ employeeId: 'b', amount: '1000' }),
      ],
      salaries: [],
      adjustments,
      openingBalances: [],
    };
    const [a = absent(), b = absent()] = summarizeMonth(input);
    expect(a).toMatchObject({ monthTotal: '155152', adjustmentIds: ['n'] });
    expect(a.future).toEqual([{ month: DEC, amount: '99576' }]);
    expect(b).toMatchObject({ monthTotal: '1000', adjustments: '0' });
    // Повторный свод по тем же данным не удваивает сумму
    expect(summarizeMonth(input).at(0)?.monthTotal).toBe('155152');
  });
});
