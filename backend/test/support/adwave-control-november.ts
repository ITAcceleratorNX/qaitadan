import { MoneyDecimal } from '../../src/platform/money/money';
import {
  payCalendar,
  splitPeriod,
  type Part,
  type PeriodFacts,
} from '../../src/modules/finance/domain/adwave-payroll';
import { period } from './adwave-payroll';

/**
 * Контрольный ноябрь 2026, прогон А (ТЗ 2.2 §11, ТЗ 2.3–2.4 §7 «Набор А»): исторические
 * суммы за полный период уже включают компоненты. Т — таргетологи, Л — тимлиды.
 * Только для тестов.
 */
export type Row = [
  name: string,
  startsOn: string,
  endsOn: string,
  novDays: number,
  periodDays: number,
  roles: Record<string, number>,
  facts?: Partial<PeriodFacts>,
];

export const ROWS: Row[] = [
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

export const NOV = '2026-11-01';
export const DEC = '2026-12-01';
const calendar = payCalendar('WEEKDAYS');

export function runA() {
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

export const sum = (parts: readonly Part[]) =>
  parts.reduce((s, p) => s.plus(p.amount), new MoneyDecimal(0));
