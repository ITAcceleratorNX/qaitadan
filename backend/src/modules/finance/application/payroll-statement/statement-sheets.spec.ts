import type { StatementRegistryLine } from './statement-registry';
import {
  type StatementFile,
  statementFileName,
  statementSheets,
} from './statement-sheets';

const line = (
  fields: Partial<StatementRegistryLine> = {},
): StatementRegistryLine => ({
  key: 'salary:e1:2026-12',
  section: 'CURRENT',
  kind: 'SALARY',
  state: 'CALCULATED',
  workMonth: '2026-12-01',
  accrualId: 'accrual',
  amount: '300000.00',
  gaps: [],
  details: { formula: 'salary', paymentTermId: null },
  recipient: { id: 'e1', name: 'Сотрудник 1', type: 'EMPLOYEE' },
  project: null,
  period: null,
  assignment: null,
  term: null,
  task: null,
  accrualStatus: 'DRAFT',
  accrualVersion: 1,
  salaryDirection: null,
  carryover: null,
  ...fields,
});
const file = (fields: Partial<StatementFile> = {}): StatementFile => ({
  head: {
    directionName: 'Production',
    month: '2026-12-01',
    status: 'APPROVED',
    revision: 2,
    isActiveRevision: true,
    runVersionNo: 5,
    composedAt: new Date('2026-12-31T20:30:00Z'),
    closedAt: null,
  },
  recipients: [],
  lines: [],
  carryovers: [],
  ...fields,
});
const cells = (sheets: ReturnType<typeof statementSheets>, name: string) => {
  const sheet = sheets.find((item) => item.name === name);
  if (!sheet) throw new Error(`No sheet ${name}`);
  return sheet.rows.map((row) =>
    Object.fromEntries(
      sheet.columns.map(({ header }, index) => [header, row[index]]),
    ),
  );
};

describe('Книга ведомости (ТЗ 3.3 §6)', () => {
  it('утверждённая ведомость ещё предварительная, время — по Алматы', () => {
    const { head } = file();
    const [summary] = statementSheets(file());
    expect(summary?.title).toEqual([
      'Ведомость Production, декабрь 2026 г.',
      'Предварительно: утверждена · версия 2 от 01.01.2027, 01:30 · расчёт версии 5',
    ]);
    expect(statementFileName('QAITADAN', head)).toBe(
      'payroll_QAITADAN_2026-12_v2_preliminary.xlsx',
    );
    expect(
      statementFileName('QAITADAN', { ...head, status: 'CLOSED' }),
    ).toContain('_final.xlsx');
  });

  it('оклад другого направления виден, но в итог выплаты не входит', () => {
    const sheets = statementSheets(
      file({
        lines: [
          line(),
          line({
            key: 'salary:e2:2026-12',
            section: 'SEPARATE',
            amount: '100000.00',
            salaryDirection: { id: 'd2', name: 'AdWave' },
          }),
          line({
            key: 'project:a1:p:2026-12-01:2026-12',
            kind: 'PROJECT_RATE',
            state: 'NEEDS_CLARIFICATION',
            amount: null,
            gaps: ['RATE_NOT_AGREED'],
          }),
        ],
      }),
    );
    expect(cells(sheets, 'Начисления')).toEqual([
      expect.objectContaining({ 'К выплате, ₸': '300000.00' }),
      expect.objectContaining({
        'К выплате, ₸': null,
        'Не входит в выплату, ₸': '100000.00',
        Пояснение: 'Учитывает ведомость «AdWave»',
      }),
      expect.objectContaining({
        'К выплате, ₸': null,
        Пояснение: 'Ставка не согласована',
      }),
      expect.objectContaining({
        Получатель: 'Итого',
        'К выплате, ₸': '300000.00',
      }),
    ]);
  });
});
