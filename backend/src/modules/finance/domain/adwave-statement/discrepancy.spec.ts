import { monthDiscrepancies, type ResultPart } from './discrepancy';

const NOV = '2026-11-01';
const DEC = '2026-12-01';
const part = (month: string, amount: string, over = {}): ResultPart => ({
  periodId: 'p1',
  projectId: 'zub',
  assignmentId: 'a1',
  employeeId: 'e1',
  projectRoleId: 'r1',
  periodStartsOn: '2026-11-02',
  month,
  amount,
  ...over,
});
const result = (parts: ResultPart[], salary?: string) => ({
  parts,
  salaries: new Map(salary ? [['lead', salary]] : []),
});
const base = {
  month: NOV,
  closed: true,
  compensated: new Map<string, string>(),
};

describe('Расхождение защищённого месяца (ТЗ 2.5 §3)', () => {
  it('закрытый месяц: разница и ноября, и закреплённого переноса', () => {
    const rows = monthDiscrepancies({
      ...base,
      stored: result([part(NOV, '66818.18'), part(DEC, '3181.82')]),
      current: result([part(NOV, '72545.45'), part(DEC, '3454.55')]),
    });
    expect(rows).toMatchObject([
      { employeeId: 'e1', delta: '6000', remaining: '6000' },
    ]);
    expect(rows[0]?.lines.map((l) => l.month)).toEqual([NOV, DEC]);
  });

  it('утверждён, но не закрыт: декабрь пересчитается сам и в разницу не входит', () => {
    const rows = monthDiscrepancies({
      ...base,
      closed: false,
      stored: result([part(NOV, '100'), part(DEC, '10')]),
      current: result([part(NOV, '100'), part(DEC, '20')]),
    });
    expect(rows).toEqual([]);
  });

  it('поправка со ссылкой на ведомость уменьшает остаток разницы', () => {
    const [row] = monthDiscrepancies({
      ...base,
      stored: result([part(NOV, '100')]),
      current: result([]),
      compensated: new Map([['e1', '-100']]),
    });
    expect(row).toMatchObject({
      delta: '-100',
      compensated: '-100',
      remaining: '0',
    });
  });

  it('оклад сравнивается отдельно; погрешность хранения — не расхождение', () => {
    const rows = monthDiscrepancies({
      ...base,
      stored: result([part(NOV, '66818.1818181818')], '330000'),
      current: result([part(NOV, '66818.18181818181818')], '430000'),
    });
    expect(rows).toMatchObject([
      { employeeId: 'lead', delta: '100000', lines: [{ kind: 'SALARY' }] },
    ]);
  });
});
