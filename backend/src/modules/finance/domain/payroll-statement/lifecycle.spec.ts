import { DomainError } from '../../../../platform/errors/domain-error';
import {
  allowedActions,
  type ComparedLine,
  registryMismatches,
  statementBlockers,
  statementChanges,
  statementMove,
  type StatementLine,
  type StatementRights,
} from '.';

const line = (fields: Partial<StatementLine> = {}): StatementLine => ({
  key: 'project:a1',
  section: 'CURRENT',
  kind: 'PROJECT_RATE',
  state: 'CALCULATED',
  employeeId: 'e1',
  isPartner: false,
  projectId: 'p1',
  projectPeriodId: null,
  assignmentId: null,
  paymentTermId: null,
  accrualId: 'x1',
  salaryDirectionId: null,
  workMonth: '2026-12-01',
  amount: '60000.00',
  gaps: [],
  details: { formula: 'rate', paymentTermId: null },
  ...fields,
});
const ALL: StatementRights = {
  FORM: true,
  SUBMIT: true,
  RETURN: true,
  APPROVE: true,
  CLOSE: true,
  EXPORT: true,
};

describe('ТЗ 3.3 §3: статусы ведомости', () => {
  it('черновик → на проверке → утверждена → закрыта; с проверки — возврат', () => {
    expect(statementMove('SUBMIT', 'DRAFT').to).toBe('ON_REVIEW');
    expect(statementMove('RETURN', 'ON_REVIEW').to).toBe('DRAFT');
    expect(statementMove('APPROVE', 'ON_REVIEW').to).toBe('APPROVED');
    expect(statementMove('CLOSE', 'APPROVED').to).toBe('CLOSED');
  });

  it.each([
    ['APPROVE', 'DRAFT'],
    ['CLOSE', 'ON_REVIEW'],
    ['RETURN', 'APPROVED'],
    ['SUBMIT', 'CLOSED'],
    ['CLOSE', 'CLOSED'],
  ] as const)('%s из статуса %s запрещён', (move, status) => {
    expect(() => statementMove(move, status)).toThrow(DomainError);
  });

  it('действия зависят от статуса, прав и препятствий; закрытая — только выгрузка', () => {
    expect(allowedActions(null, ALL, [])).toEqual(['FORM']);
    expect(allowedActions('DRAFT', ALL, [])).toEqual([
      'REFRESH',
      'SUBMIT',
      'EXPORT',
    ]);
    expect(allowedActions('DRAFT', ALL, ['HAS_GAPS'])).toEqual([
      'REFRESH',
      'EXPORT',
    ]);
    expect(allowedActions('ON_REVIEW', ALL, ['OUTDATED'])).toEqual([
      'RETURN',
      'EXPORT',
    ]);
    expect(allowedActions('ON_REVIEW', { ...ALL, RETURN: false }, [])).toEqual([
      'APPROVE',
      'EXPORT',
    ]);
    expect(allowedActions('APPROVED', ALL, [])).toEqual(['CLOSE', 'EXPORT']);
    expect(allowedActions('CLOSED', ALL, [])).toEqual(['EXPORT']);
  });

  it('препятствия: устарела, пропуски, оклад не распределён, реестр не сходится', () => {
    const ready = {
      isCurrent: true,
      totals: { issueCount: 0 },
      undecidedCount: 0,
      mismatchCount: 0,
    };
    expect(statementBlockers(ready)).toEqual([]);
    expect(
      statementBlockers({
        ...ready,
        totals: { issueCount: 1 },
        undecidedCount: 1,
      }),
    ).toEqual(['SALARY_DIRECTION_NOT_SET']);
    expect(
      statementBlockers({
        isCurrent: false,
        totals: { issueCount: 3 },
        undecidedCount: 1,
        mismatchCount: 2,
      }),
    ).toEqual([
      'OUTDATED',
      'HAS_GAPS',
      'SALARY_DIRECTION_NOT_SET',
      'TOTALS_MISMATCH',
    ]);
  });
});

describe('Разница версий и сверка с реестром', () => {
  it('60 000 → 66 666,67: разница +6 666,67; прежние строки не показываются', () => {
    const same: ComparedLine = line({ key: 'same' });
    expect(
      statementChanges(
        [line(), same, line({ key: 'gone', amount: '100.00' })],
        [line({ amount: '66666.67' }), same],
      ).map(({ key, difference, after }) => [key, difference, after?.amount]),
    ).toEqual([
      ['gone', '-100.00', undefined],
      ['project:a1', '6666.67', '66666.67'],
    ]);
  });

  it('будущий остаток и «Учтён отдельно» меняются, а выплата — нет', () => {
    expect(
      statementChanges(
        [line({ section: 'FUTURE', amount: '1.00' })],
        [line({ section: 'FUTURE', amount: '2.00' })],
      ),
    ).toMatchObject([{ difference: '0.00' }]);
    expect(
      statementChanges([line()], [line({ section: 'SEPARATE' })]),
    ).toMatchObject([{ difference: '-60000.00' }]);
  });

  it('реестр: нет начисления, оно же в другой строке, другая сумма', () => {
    const entry = { amount: '60000.00', isCancelled: false };
    const registry = new Map([
      ['x1', entry],
      ['x2', { ...entry, amount: '1.00' }],
      ['x3', { ...entry, isCancelled: true }],
    ]);
    expect(
      registryMismatches(
        [
          line(),
          line({ key: 'again' }),
          line({ key: 'other', accrualId: 'x2' }),
          line({ key: 'cancelled', accrualId: 'x3' }),
          line({ key: 'none', accrualId: null }),
          line({ key: 'future', section: 'FUTURE', accrualId: null }),
        ],
        registry,
      ),
    ).toEqual([
      { key: 'again', reason: 'DUPLICATE' },
      { key: 'other', reason: 'AMOUNT' },
      { key: 'cancelled', reason: 'MISSING' },
      { key: 'none', reason: 'MISSING' },
    ]);
  });
});
