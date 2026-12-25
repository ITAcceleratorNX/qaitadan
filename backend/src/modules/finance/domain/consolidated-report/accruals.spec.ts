import type { AccrualsSource } from '../adwave-report';
import type { SnapshotEmployee } from '../adwave-statement';
import {
  adwavePaySource,
  payReport,
  sortPay,
  STATEMENT_MISMATCH,
  type PayLine,
  type PaySource,
  type ReportDirection,
} from './index';

const MONTH = '2026-12-01';
const ADWAVE: ReportDirection = { id: 'aw', name: 'AdWave', kind: 'ADWAVE' };
const PRODUCTION: ReportDirection = {
  id: 'pr',
  name: 'Production',
  kind: 'PRODUCTION',
};
let next = 0;
const line = (
  direction: ReportDirection,
  amount: string | null,
  over: Partial<PayLine> = {},
): PayLine => ({
  key: `line-${String((next += 1))}`,
  directionId: direction.id,
  employeeId: 'emp',
  recipientType: 'EMPLOYEE',
  section: 'CURRENT',
  component: 'VARIABLE',
  kind: 'PROJECT_RATE',
  projectId: null,
  projectName: null,
  projectPeriodId: null,
  assignmentId: null,
  roleName: null,
  workMonth: MONTH,
  amount,
  issues: [],
  salaryDirectionId: null,
  paymentTermId: null,
  accrualId: null,
  carry: null,
  ...over,
});
const salary = (
  direction: ReportDirection,
  amount: string,
  over: Partial<PayLine> = {},
) => line(direction, amount, { component: 'SALARY', kind: 'SALARY', ...over });
const source = (
  direction: ReportDirection,
  lines: PayLine[],
  over: Partial<PaySource> = {},
): PaySource => ({
  direction,
  calculated: true,
  hasStatement: true,
  locked: true,
  lines,
  employeeIssues: new Map(),
  ...over,
});
const report = (
  sources: PaySource[],
  filter: Parameters<typeof payReport>[1] = {},
  members: string[] = [],
) =>
  payReport(
    {
      sources,
      names: new Map([
        ['emp', 'Айгерим'],
        ['partner', 'Студия'],
      ]),
      memberships: new Map([['emp', new Set(members)]]),
    },
    filter,
  );

const onProject = (id: string) => ({ projectId: id, projectName: id });
/** Пример ТЗ 4.1 §5: 420 000 в Production и 60 000 в AdWave. */
const PROD = [
  salary(PRODUCTION, '300000.00'),
  line(PRODUCTION, '70000.00', onProject('first')),
  line(PRODUCTION, '50000.00', onProject('second')),
];
const AW = [line(ADWAVE, '60000.00', onProject('target'))];
const BOTH = [source(ADWAVE, AW), source(PRODUCTION, PROD)];

describe('сводные начисления месяца', () => {
  it('сотрудник двух направлений — одна строка: 480 000, оклад один раз', () => {
    const { rows, employees, preliminary } = report(BOTH);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      salary: '300000.00',
      variable: '180000.00',
      payable: '480000.00',
      state: 'CONFIRMED',
      conflicts: [],
    });
    expect(
      rows[0]?.directions.map((d) => [d.directionId, d.payable, d.salaryPlace]),
    ).toEqual([
      ['aw', '60000', 'ELSEWHERE'],
      ['pr', '420000.00', 'HERE'],
    ]);
    expect(employees.total).toMatchObject({
      recipients: 1,
      payable: { value: '480000.00', included: 1, total: 1 },
    });
    expect(preliminary).toBe(false);
  });

  it('до ведомости выплаты нет, а начислено по направлению — вместе с окладом', () => {
    const lines = [
      salary(ADWAVE, '250000.00'),
      line(ADWAVE, '45600.40'),
      line(ADWAVE, '-100.00', { component: 'ADJUSTMENT', kind: 'PENALTY' }),
      line(ADWAVE, '4000.00', { section: 'INCOMING' }),
      line(ADWAVE, '9000.00', { section: 'FUTURE' }),
    ];
    const draft = source(ADWAVE, lines, { hasStatement: false, locked: false });
    expect(report([draft]).rows[0]?.directions[0]).toMatchObject({
      payable: null,
      accrued: '295500',
      salaryPlace: 'HERE',
    });
    const unknown = source(ADWAVE, [line(ADWAVE, null)]);
    expect(report([unknown]).rows[0]?.directions[0]?.accrued).toBeNull();
  });

  it('отбор по проекту: 70 000, а оклад и выплата месяца не раскрыты', () => {
    const { rows, employees } = report(BOTH, { projectId: 'first' });
    expect(rows[0]).toMatchObject({
      projectAmount: '70000.00',
      salary: null,
      payable: null,
      conflicts: [],
    });
    expect(employees.total.payable.value).toBeNull();
  });

  it('партнёр не увеличивает сотрудников', () => {
    const partner = line(PRODUCTION, '40000.00', {
      employeeId: 'partner',
      recipientType: 'PARTNER',
    });
    const sources = [
      source(ADWAVE, AW),
      source(PRODUCTION, [...PROD, partner]),
    ];
    const all = report(sources);
    expect(all.employees.total.payable.value).toBe('480000.00');
    expect(all.partners.total).toMatchObject({
      recipients: 1,
      payable: { value: '40000.00' },
    });
    expect(
      report(sources, { recipientType: 'PARTNER' }).rows.map((r) => r.key),
    ).toEqual(['PARTNER:partner']);
  });

  it('оклад в двух ведомостях: конфликт, итог неполный', () => {
    const { rows, employees } = report([
      source(ADWAVE, [...AW, salary(ADWAVE, '300000.00')]),
      source(PRODUCTION, PROD),
    ]);
    expect(rows[0]).toMatchObject({
      state: 'NEEDS_REVIEW',
      conflicts: ['SALARY_TWICE'],
      salary: null,
      payable: null,
    });
    expect(employees.total.payable).toEqual({
      value: null,
      included: 0,
      total: 1,
    });
  });

  it('ведомость оклада не выбрана или оклада в ней нет', () => {
    const undecided = report([
      source(PRODUCTION, [
        salary(PRODUCTION, '300000.00', { section: 'UNDECIDED' }),
      ]),
    ]);
    expect(undecided.rows[0]?.conflicts).toEqual(['SALARY_UNDECIDED']);
    const separate = source(PRODUCTION, [
      salary(PRODUCTION, '300000.00', {
        section: 'SEPARATE',
        salaryDirectionId: 'aw',
      }),
      line(PRODUCTION, '70000.00'),
    ]);
    expect(report([source(ADWAVE, AW), separate]).rows[0]).toMatchObject({
      conflicts: ['SALARY_NOT_IN_HOME'],
      payable: null,
    });
    // Другое направление не выбрано или закрыто: о нём ничего не говорим
    expect(report([separate]).rows[0]).toMatchObject({
      conflicts: [],
      payable: '70000.00',
      directions: [{ salaryPlace: 'ELSEWHERE' }],
    });
  });

  it('нет обязательной ведомости: начисления видны, общей выплаты нет', () => {
    const { rows, employees, statementMissing, preliminary } = report([
      source(ADWAVE, AW, { hasStatement: false, locked: false }),
      source(PRODUCTION, PROD),
    ]);
    expect(rows[0]).toMatchObject({
      variable: '180000.00',
      payable: null,
      state: 'PRELIMINARY',
      conflicts: ['STATEMENT_MISSING'],
    });
    expect({ statementMissing, preliminary }).toEqual({
      statementMissing: true,
      preliminary: true,
    });
    expect(employees.total.payable.value).toBeNull();
    expect(
      employees.directions.map((d) => [d.directionId, d.payable.value]),
    ).toEqual([
      ['aw', null],
      ['pr', '420000.00'],
    ]);
  });

  it('месяц направления не рассчитан: выплата его участника неизвестна', () => {
    const idle = source(ADWAVE, [], {
      calculated: false,
      hasStatement: false,
      locked: false,
    });
    const production = source(PRODUCTION, PROD);
    expect(report([idle, production], {}, ['aw', 'pr']).rows[0]?.payable).toBe(
      null,
    );
    expect(report([idle, production], {}, ['pr']).rows[0]?.payable).toBe(
      '420000.00',
    );
  });

  it('ответили не все источники: выплата сотрудника не показана', () => {
    const { rows } = payReport(
      {
        sources: [source(PRODUCTION, PROD)],
        names: new Map(),
        memberships: new Map(),
        partial: true,
      },
      {},
    );
    expect(rows[0]).toMatchObject({ payable: null, variable: '120000.00' });
  });

  it('остатки: входящий уже в выплате, будущий — справочно', () => {
    const { rows } = report([
      source(PRODUCTION, [
        line(PRODUCTION, '36000.00', { section: 'INCOMING' }),
        line(PRODUCTION, '54000.00'),
        line(PRODUCTION, '20000.00', { section: 'FUTURE' }),
        line(PRODUCTION, '-5000.00', { component: 'ADJUSTMENT' }),
      ]),
    ]);
    expect(rows[0]).toMatchObject({
      incoming: '36000.00',
      variable: '54000.00',
      adjustments: '-5000.00',
      future: '20000.00',
      payable: '85000.00',
    });
  });

  it('доли складываются до округления, а не после', () => {
    const { rows } = report([
      source(ADWAVE, [line(ADWAVE, '0.4'), line(ADWAVE, '0.4')]),
      source(PRODUCTION, [line(PRODUCTION, '0.4')]),
    ]);
    expect(rows[0]?.payable).toBe('1.20');
    expect(rows[0]?.directions[0]?.payable).toBe('1');
  });

  it('не рассчитанная часть — «Требует уточнения», а не ноль', () => {
    const { rows, employees } = report([
      source(PRODUCTION, [
        line(PRODUCTION, null, { issues: ['RATE_MISSING'] }),
      ]),
    ]);
    expect(rows[0]).toMatchObject({
      state: 'NEEDS_REVIEW',
      variable: null,
      payable: null,
      issues: [{ directionId: 'pr', code: 'RATE_MISSING' }],
    });
    expect(employees.total.incomplete).toBe(1);
    expect(
      report([source(PRODUCTION, PROD)], { status: 'NEEDS_REVIEW' }).rows,
    ).toEqual([]);
  });

  it('сортировка: неизвестные суммы — в конце при любом порядке', () => {
    const { rows } = report([
      source(PRODUCTION, [
        line(PRODUCTION, '10.00', { employeeId: 'a' }),
        line(PRODUCTION, null, { employeeId: 'b', issues: ['X'] }),
        line(PRODUCTION, '20.00', { employeeId: 'c' }),
      ]),
    ]);
    const ids = (order: 'asc' | 'desc') =>
      sortPay(rows, 'payable', order).map((r) => r.employeeId);
    expect(ids('asc')).toEqual(['a', 'c', 'b']);
    expect(ids('desc')).toEqual(['c', 'a', 'b']);
    expect(sortPay(rows, 'employee', 'asc').map((r) => r.employeeId)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});

describe('части начислений AdWave', () => {
  const employee: SnapshotEmployee = {
    employeeId: 'emp',
    employeeName: 'Айгерим',
    newParts: '60000',
    incoming: '7000',
    openingBalance: '2000',
    salary: '250000',
    salaryProjectCount: 3,
    penalties: '1000',
    adjustments: '500',
    monthTotal: '309500',
    preliminary: '316500',
    future: [{ month: '2027-01-01', amount: '3000' }],
    complete: true,
    issueCodes: [],
    items: [
      {
        periodId: 'new',
        assignmentId: 'as',
        projectId: 'p1',
        projectName: 'Новый',
        roleName: 'Таргетолог',
        periodStartsOn: '2026-12-02',
        parts: [
          { month: MONTH, amount: '60000' },
          { month: '2027-01-01', amount: '3000' },
        ],
        issueCodes: [],
      },
      {
        periodId: 'old',
        assignmentId: 'as',
        projectId: 'p2',
        projectName: 'Прежний',
        roleName: 'Таргетолог',
        periodStartsOn: '2026-11-20',
        parts: [
          { month: '2026-11-01', amount: '9000' },
          { month: MONTH, amount: '5000' },
        ],
        issueCodes: [],
      },
    ],
    adjustmentRows: [
      {
        id: 'pen',
        kind: 'PENALTY',
        projectId: 'p1',
        amount: '1000',
        targetMonth: MONTH,
      },
      {
        id: 'adj',
        kind: 'ADJUSTMENT',
        projectId: null,
        amount: '500',
        targetMonth: MONTH,
      },
    ],
  } as unknown as SnapshotEmployee;
  const accruals = (e: SnapshotEmployee): AccrualsSource => ({
    month: MONTH,
    employees: [e],
    locked: true,
    hasStatement: true,
    carried: [],
    statements: new Map(),
  });
  const read = (e: SnapshotEmployee) =>
    adwavePaySource(accruals(e), ADWAVE, {
      calculated: true,
      partners: new Set(),
    });

  it('части сходятся с ведомостью; прошлый месяц второй раз не входит', () => {
    const own = read(employee);
    expect(own.employeeIssues.size).toBe(0);
    expect(own.lines.map((l) => [l.section, l.component, l.amount])).toEqual([
      ['CURRENT', 'VARIABLE', '60000'],
      ['FUTURE', 'VARIABLE', '3000'],
      ['INCOMING', 'VARIABLE', '5000'],
      ['CURRENT', 'SALARY', '250000'],
      ['INCOMING', 'VARIABLE', '2000'],
      ['CURRENT', 'ADJUSTMENT', '-1000.00'],
      ['CURRENT', 'ADJUSTMENT', '500'],
    ]);
    expect(new Set(own.lines.map((l) => l.key)).size).toBe(own.lines.length);
    expect(report([own]).rows[0]).toMatchObject({
      payable: '316500.00',
      future: '3000.00',
    });
  });

  it('расхождение с ведомостью видно, а не выравнивается', () => {
    const own = read({ ...employee, preliminary: '316000' });
    expect(own.employeeIssues.get('emp')).toEqual([STATEMENT_MISMATCH]);
    expect(report([own]).rows[0]?.state).toBe('NEEDS_REVIEW');
  });
});
