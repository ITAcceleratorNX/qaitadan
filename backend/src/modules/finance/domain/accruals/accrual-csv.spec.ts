import { accrualsCsv, type CsvAccrual } from './accrual-csv';

const row = (overrides: Partial<CsvAccrual> = {}): CsvAccrual => ({
  accrualMonth: '2026-11-01',
  employeeName: 'Сотрудник Первый',
  projectName: 'Проект; "Альфа"',
  kind: 'PER_UNIT',
  status: 'APPROVED',
  amount: '16500.00',
  currency: 'KZT',
  amountKzt: '16500.00',
  blockerCode: null,
  calculation: {
    quantity: '3',
    unitRate: null,
    factor: null,
    workingDays: null,
    monthWorkingDays: null,
    formulaVersion: 'accruals-v1',
    basisConfirmedAt: null,
  },
  ...overrides,
});
const label = (_name: string, code: string) => `<${code}>`;
const lines = (csv: string) =>
  csv
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n');

describe('accrualsCsv', () => {
  it('UTF-8 с BOM, «;», подписи значений; без права на основания — без расчёта', () => {
    const csv = accrualsCsv([row()], { basis: false, label });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(lines(csv)).toEqual([
      'Месяц;Сотрудник;Проект;Вид;Статус;Сумма;Валюта;Сумма, KZT;Причина уточнения',
      '2026-11;Сотрудник Первый;"Проект; ""Альфа""";<PER_UNIT>;<APPROVED>;16500.00;KZT;16500.00;',
    ]);
  });

  it('с правом на основания — колонки расчёта; у строки без права они пусты', () => {
    const csv = accrualsCsv(
      [
        row(),
        row({
          calculation: null,
          amount: null,
          amountKzt: null,
          blockerCode: 'RATE_NOT_AGREED',
        }),
      ],
      { basis: true, label },
    );
    const [header, first, second] = lines(csv);
    expect(header?.split(';')).toHaveLength(16);
    expect(first?.endsWith(';3;;;;;accruals-v1;')).toBe(true);
    expect(second).toBe(
      '2026-11;Сотрудник Первый;"Проект; ""Альфа""";<PER_UNIT>;<APPROVED>;;KZT;;<RATE_NOT_AGREED>;;;;;;;',
    );
  });

  it('текст, похожий на формулу, экранируется, а отрицательная сумма — нет', () => {
    const csv = accrualsCsv(
      [row({ employeeName: '=HYPERLINK("x")', amount: '-3500.00' })],
      { basis: false, label },
    );
    expect(lines(csv)[1]).toMatch(/^2026-11;"'=HYPERLINK\(""x""\)";/);
    expect(lines(csv)[1]).toContain(';-3500.00;');
  });
});
