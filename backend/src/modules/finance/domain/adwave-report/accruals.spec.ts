import type { SnapshotEmployee, SnapshotItem } from '../adwave-statement';
import {
  accrualRows,
  carryLines,
  type AccrualsSource,
  type CarryRecord,
} from './index';

const NOV = '2026-11-01';
const DEC = '2026-12-01';
const part = (month: string, amount: string, carried = false) => ({
  month,
  from: month,
  to: month,
  days: 1,
  periodDays: 4,
  sharePercent: '100',
  amount,
  ...(carried ? { carried } : {}),
});
const item = (over: Partial<SnapshotItem> = {}): SnapshotItem => ({
  periodId: 'p1',
  assignmentId: 'a1',
  projectId: 'x',
  projectName: 'X',
  projectRoleId: 'r1',
  roleCode: 'TARGETOLOGIST',
  roleName: 'Таргетолог',
  periodStartsOn: '2026-11-18',
  periodEndsOn: '2026-12-17',
  fullAmount: '80000',
  rateGrade: null,
  sharePercent: '100',
  validFrom: '2026-11-18',
  lastDay: null,
  zeroReason: null,
  components: [],
  issueCodes: [],
  parts: [part(NOV, '60000'), part(DEC, '20000')],
  ...over,
});
const employee = (over: Partial<SnapshotEmployee> = {}): SnapshotEmployee => ({
  employeeId: 'e1',
  employeeName: 'Сотрудник 01',
  newParts: '60000',
  incoming: '0',
  openingBalance: null,
  salary: '0',
  salaryProjectCount: null,
  penalties: '0',
  adjustments: '0',
  monthTotal: '60000',
  preliminary: '60000',
  future: [{ month: DEC, amount: '20000' }],
  complete: true,
  issueCodes: [],
  items: [item()],
  adjustmentRows: [],
  ...over,
});
const source = (over: Partial<AccrualsSource> = {}): AccrualsSource => ({
  month: NOV,
  employees: [employee()],
  locked: false,
  hasStatement: true,
  carried: [],
  statements: new Map([[NOV, { id: 'st-11', status: 'DRAFT' }]]),
  ...over,
});
const record: CarryRecord = {
  periodId: 'p1',
  assignmentId: 'a1',
  employeeId: 'e1',
  projectId: 'x',
  projectName: 'X',
  roleName: 'Таргетолог',
  sourceMonth: NOV,
  statementId: 'st-11',
  amount: '20000',
};
const december = (over: Partial<AccrualsSource> = {}) =>
  source({
    month: DEC,
    employees: [
      employee({
        newParts: '0',
        incoming: '20000',
        monthTotal: '0',
        preliminary: '20000',
        future: [],
        items: [
          item({ parts: [part(NOV, '60000'), part(DEC, '20000', true)] }),
        ],
      }),
    ],
    carried: [record],
    statements: new Map([
      [NOV, { id: 'st-11', status: 'CLOSED' }],
      [DEC, { id: 'st-12', status: 'DRAFT' }],
    ]),
    ...over,
  });

describe('Отчёт AdWave: начисления за месяц (ТЗ 2.7 §4)', () => {
  it('ноябрь: к выплате 60 000 ₸, будущий остаток 20 000 ₸', () => {
    const { totals } = accrualRows(source(), {});
    expect(totals).toMatchObject({
      employees: 1,
      preliminary: '60000',
      confirmed: '0',
      payable: '60000',
      future: '20000',
      projectAmount: null,
    });
    const { future, incoming } = carryLines(source(), employee());
    expect(incoming).toEqual([]);
    expect(future).toMatchObject([
      { targetMonth: DEC, amount: '20000', state: 'SOURCE_NOT_CLOSED' },
    ]);
  });

  it('декабрь: та же часть — входящий остаток со ссылкой на ноябрь, один раз', () => {
    const s = december();
    const { totals, rows } = accrualRows(s, {});
    expect(totals).toMatchObject({
      incoming: '20000',
      payable: '20000',
      confirmed: '20000',
      preliminary: '0',
      future: '0',
    });
    expect(rows[0]?.carryProblems).toBe(0);
    expect(carryLines(s, s.employees[0] as SnapshotEmployee)).toMatchObject({
      incoming: [
        { sourceMonth: NOV, statementId: 'st-11', state: 'CONFIRMED' },
      ],
      future: [],
    });
  });

  it('подтверждение меняет категорию части, а не сумму', () => {
    const open = accrualRows(source(), {}).totals;
    const locked = accrualRows(source({ locked: true }), {}).totals;
    expect([open.preliminary, open.confirmed]).toEqual(['60000', '0']);
    expect([locked.preliminary, locked.confirmed]).toEqual(['0', '60000']);
    expect(locked.payable).toBe(open.payable);
  });

  it.each([
    [{ carried: [] }, 'SOURCE_MISSING'],
    [{ carried: [{ ...record, amount: '19000' }] }, 'AMOUNT_DIFFERS'],
    [
      {
        carried: [],
        statements: new Map([[NOV, { id: 's', status: 'DRAFT' }]]),
      },
      'SOURCE_NOT_CLOSED',
    ],
  ])('источник не подтверждает перенос: %#', (over, state) => {
    const s = december(over);
    const [line] = carryLines(s, s.employees[0] as SnapshotEmployee).incoming;
    expect(line?.state).toBe(state);
  });

  it('перенос записан, а в месяце его нет — расхождение без новой суммы', () => {
    const s = december({
      employees: [employee({ items: [], incoming: '0', future: [] })],
    });
    const { rows, totals } = accrualRows(s, {});
    expect(rows[0]?.carryProblems).toBe(1);
    expect(totals.incoming).toBe('0');
  });

  it('отбор по проекту: без общего оклада, выплаты и поправок без привязки', () => {
    const lead = employee({
      salary: '250000',
      preliminary: '320000',
      items: [
        item(),
        item({ periodId: 'p2', projectId: 'y', projectName: 'Y' }),
      ],
      adjustmentRows: [
        ['x', 'PENALTY', '5000'],
        [null, 'ADJUSTMENT', '7000'],
      ].map(([projectId, kind, amount], i) => ({
        id: String(i),
        kind: kind as string,
        amount: amount as string,
        reason: 'Основание',
        targetMonth: NOV,
        projectId: projectId as string | null,
        sourceStatementId: null,
      })),
    });
    const s = source({ employees: [lead] });
    const { rows, totals } = accrualRows(s, { projectId: 'x' });
    expect(rows[0]).toMatchObject({
      salary: null,
      payable: null,
      projectAmount: '55000',
      penalties: '-5000',
      adjustments: '0',
    });
    expect(totals).toMatchObject({
      payable: null,
      salary: null,
      openingBalance: null,
      projectAmount: '55000',
    });
    expect(accrualRows(s, {}).totals).toMatchObject({
      salary: '250000',
      penalties: '-5000',
      adjustments: '7000',
    });
    // Два проекта — один человек
    expect(accrualRows(s, {}).totals.employees).toBe(1);
    expect(accrualRows(s, { projectId: 'нет' }).rows).toEqual([]);
  });

  it('ведомости нет: начисления видны, итога к выплате нет', () => {
    const { totals } = accrualRows(source({ hasStatement: false }), {});
    expect(totals).toMatchObject({ payable: null, preliminary: '60000' });
  });

  it('пропуск у строки: статус «Требует уточнения» и отбор по нему', () => {
    const s = source({
      employees: [
        employee(),
        employee({ employeeId: 'e2', complete: false, issueCodes: ['X'] }),
      ],
    });
    expect(
      accrualRows(s, { status: 'NEEDS_REVIEW' }).rows.map((r) => r.employeeId),
    ).toEqual(['e2']);
  });
});
