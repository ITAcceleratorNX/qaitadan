import { MoneyDecimal } from '../../../../platform/money/money';
import { period } from '../../../../../test/support/adwave-payroll';
import { toTenge } from './month-summary';
import { payCalendar } from './pay-calendar';
import { splitPeriod, type Part } from './participation';
import type { PeriodFacts } from './types';

/**
 * Контрольный расчёт за ноябрь 2026, прогон А (ТЗ 2.2 §11): исторические суммы за полный
 * период уже включают компоненты, поэтому на вход идут готовые суммы. Т — таргетологи,
 * Л — тимлиды. Проверяются дни, части по ролям и итоги до корректировок.
 */
type Row = [
  name: string,
  startsOn: string,
  endsOn: string,
  novDays: number,
  periodDays: number,
  roles: Record<string, number>,
  facts?: Partial<PeriodFacts>,
];

const ROWS: Row[] = [
  [
    'A4',
    '2026-11-01',
    '2026-11-30',
    11,
    21,
    { T1: 68000 },
    { isRefund: true, terminatedOn: '2026-11-16' },
  ],
  [
    'The code + one peptide',
    '2026-11-01',
    '2026-11-30',
    21,
    21,
    { T2: 70000, L1: 35000 },
  ],
  ['Жанамен', '2026-11-01', '2026-11-30', 21, 21, { T3: 83000, L2: 35000 }],
  ['DR.ZUB', '2026-11-02', '2026-12-01', 21, 22, { T4: 70000, L2: 35000 }],
  [
    'Chimbulak Development',
    '2026-11-02',
    '2026-12-01',
    21,
    22,
    { T2: 70000, L1: 35000 },
  ],
  [
    'GC Education',
    '2026-11-03',
    '2026-12-02',
    20,
    22,
    { T3: 93000, L1: 55000 },
  ],
  [
    'ИП Сулейменова Чова',
    '2026-11-04',
    '2026-12-03',
    19,
    22,
    { T3: 83000, L1: 35000 },
  ],
  ['Virtus Boxing Club', '2026-11-06', '2026-12-05', 17, 21, { T2: 70000 }],
  ['Астон Эва', '2026-11-07', '2026-12-06', 16, 20, { T5: 70000, L2: 35000 }],
  ['Астон Айса', '2026-11-07', '2026-12-06', 16, 20, { T2: 70000, L2: 35000 }],
  ['Temir Tulpar', '2026-11-08', '2026-12-07', 16, 21, { T4: 70000 }],
  [
    'Бота • временный',
    '2026-11-09',
    '2026-12-08',
    16,
    22,
    { T6: 72000, L2: 50000 },
  ],
  [
    'Школа «Пифагор»',
    '2026-11-13',
    '2026-12-12',
    12,
    21,
    { T3: 83000, L2: 35000 },
  ],
  ['Xplus', '2026-11-16', '2026-12-15', 11, 22, { T1: 68000, L1: 35000 }],
  [
    'Study On Орал',
    '2026-11-17',
    '2026-11-30',
    10,
    10,
    { T4: 70000, L1: 35000 },
  ],
  ['ИНЕУ', '2026-11-18', '2026-12-17', 9, 22, { L1: 35000 }],
  ['Артрия', '2026-11-19', '2026-12-18', 8, 22, { L1: 35000 }],
  [
    'StudyON Кыргызстан',
    '2026-11-20',
    '2026-12-19',
    7,
    21,
    { T3: 93000, L1: 55000 },
  ],
  [
    'StudyON Актобе и Семей',
    '2026-11-20',
    '2026-12-19',
    7,
    21,
    { T3: 93000, L1: 55000 },
  ],
  [
    'StudyON курсы',
    '2026-11-20',
    '2026-12-19',
    7,
    21,
    { T3: 93000, L1: 55000 },
  ],
  ['ProPeptides', '2026-11-28', '2026-12-27', 1, 20, { T2: 70000, L1: 35000 }],
  ['The One System', '2026-11-28', '2026-12-27', 1, 20, { T1: 68000 }],
];

const NOV = '2026-11-01';
const DEC = '2026-12-01';
const calendar = payCalendar('WEEKDAYS');

function runA() {
  return ROWS.map(
    ([name, startsOn, endsOn, novDays, periodDays, roles, facts]) => {
      const split = splitPeriod(
        period({ periodId: name, projectId: name, startsOn, endsOn, ...facts }),
        Object.entries(roles).map(([code, amount]) => ({
          assignmentId: `${name}/${code}`,
          employeeId: code,
          roleCode: code.startsWith('L') ? 'TEAM_LEAD' : 'TARGETOLOGIST',
          validFrom: startsOn,
          validTo: null,
          sharePercent: '100',
          fullAmount: String(amount),
        })),
        calendar,
      );
      return { name, novDays, periodDays, split };
    },
  );
}

const sum = (parts: readonly Part[]) =>
  parts.reduce((s, p) => s.plus(p.amount), new MoneyDecimal(0));

describe('AdWave: контрольный прогон А за ноябрь 2026 (ТЗ 2.2 §11)', () => {
  const run = runA();
  const parts = run.flatMap((r) => r.split.parts);

  it('оплачиваемые дни ноября и рабочие дни полного срока совпадают с таблицей', () => {
    for (const { name, novDays, periodDays, split } of run) {
      expect([name, split.periodDays]).toEqual([name, periodDays]);
      const november = split.parts.filter((p) => p.month === NOV);
      for (const p of november) expect([name, p.days]).toEqual([name, novDays]);
    }
  });

  it('22 проекта, 38 начислений; ноябрь 1 469 879 ₸, остаток на декабрь 749 740 ₸', () => {
    expect(run).toHaveLength(22);
    expect(new Set(parts.map((p) => p.assignmentId)).size).toBe(38);
    expect(toTenge(sum(parts.filter((p) => p.month === NOV)))).toBe('1469879');
    expect(toTenge(sum(parts.filter((p) => p.month === DEC)))).toBe('749740');
  });

  it.each([
    ['L1', '284932'],
    ['L2', '180773'],
    ['T1', '73019'],
    ['T2', '252985'],
    ['T3', '379656'],
    ['T4', '190152'],
    ['T5', '56000'],
    ['T6', '52364'],
  ])('части ноября %s — %s ₸ (столбец «Части» §12)', (code, expected) => {
    const own = parts.filter((p) => p.employeeId === code && p.month === NOV);
    expect(toTenge(sum(own))).toBe(expected);
  });

  it('A4: декабрьская часть равна нулю после расторжения', () => {
    const a4 = run.find((r) => r.name === 'A4');
    expect(a4?.split.parts.filter((p) => p.month === DEC)).toEqual([]);
  });
});
