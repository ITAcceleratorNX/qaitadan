import { planEntries, planSummary, type StoredEntry } from './entry-plan';
import { accrualLine, informationLine } from './payroll-line';
import { runCounts, runLines } from './run-lines';
import { draftLine, reviewLine } from '../accruals/accrual-line';

const head = {
  kind: 'SALARY' as const,
  idempotencyKey: 'salary:e1:2026-12',
  accrualMonth: '2026-12-01',
  currency: 'KZT',
};
const breakdown = { formula: 'fixedAmount', paymentTermId: 't1' };
const refs = { employeeId: 'e1', paymentTermId: 't1' };
const salary = (amount: string, details: object = {}) =>
  accrualLine(
    refs,
    draftLine(head, amount, { breakdown: { ...breakdown, ...details } }),
  );
const unclear = accrualLine(
  refs,
  reviewLine(head, ['SALARY_END_NOT_SET'], { breakdown }),
);
const stored = (
  amount: string | null,
  change: Partial<StoredEntry> = {},
): StoredEntry => ({
  id: 'accrual',
  idempotencyKey: head.idempotencyKey,
  kind: 'SALARY',
  status: 'DRAFT',
  employeeId: 'e1',
  projectId: null,
  projectPeriodId: null,
  assignmentId: null,
  paymentTermId: 't1',
  amount,
  amountKzt: amount,
  blockerCode: null,
  breakdown: { ...breakdown, blockers: [] },
  ...change,
});
const outcomes = (plans: ReturnType<typeof planEntries>) =>
  plans.map((plan) => [plan.outcome, plan.detailsChanged]);

describe('План записи в реестр начислений', () => {
  it('новая, прежняя и изменённая строка; отменённая создаётся заново с тем же ID', () => {
    const line = salary('300000');
    expect(outcomes(planEntries([line], []))).toEqual([['NEW', false]]);
    expect(outcomes(planEntries([line], [stored('300000.00')]))).toEqual([
      ['UNCHANGED', false],
    ]);
    expect(outcomes(planEntries([line], [stored('250000.00')]))).toEqual([
      ['CHANGED', false],
    ]);
    const [revived] = planEntries(
      [line],
      [stored('300000.00', { status: 'CANCELLED' })],
    );
    expect(revived).toMatchObject({
      outcome: 'NEW',
      stored: { id: 'accrual' },
    });
  });

  it('другие условия при той же сумме — изменение: основание подтверждают заново', () => {
    expect(
      outcomes(
        planEntries(
          [salary('300000')],
          [stored('300000.00', { paymentTermId: 'previous' })],
        ),
      ),
    ).toEqual([['CHANGED', false]]);
  });

  it('сумма прежняя, а входные данные другие — обновляется только расшифровка', () => {
    expect(
      outcomes(
        planEntries(
          [salary('300000', { accepted: '12' })],
          [stored('300000.00')],
        ),
      ),
    ).toEqual([['UNCHANGED', true]]);
  });

  it('основания больше нет: черновик снимается, утверждённая строка остаётся с пометкой', () => {
    expect(outcomes(planEntries([], [stored('300000.00')]))).toEqual([
      ['STALE', false],
    ]);
    expect(
      outcomes(planEntries([], [stored('300000.00', { status: 'APPROVED' })])),
    ).toEqual([['DIVERGES', false]]);
    expect(
      planEntries([], [stored('300000.00', { status: 'CANCELLED' })]),
    ).toEqual([]);
  });

  it('сводка: незаполненное считается и среди новых', () => {
    expect(planSummary(planEntries([unclear], []))).toEqual({
      new: 1,
      changed: 0,
      unchanged: 0,
      diverges: 0,
      stale: 0,
      blocked: 1,
    });
  });
});

describe('Строки версии расчёта', () => {
  const open = { locked: false, approved: new Set<string>() };
  const lines = (
    line: ReturnType<typeof salary>[],
    rows: StoredEntry[],
    context = open,
  ) => runLines(line, planEntries(line, rows), context);

  it('утверждённая сумма не меняется, рядом — новая расчётная', () => {
    const approved = stored('300000.00', { status: 'APPROVED' });
    expect(lines([salary('250000')], [approved])).toEqual([
      expect.objectContaining({
        state: 'CALCULATED',
        amount: '300000.00',
        isProtected: true,
        diverges: true,
        calculatedAmount: '250000.00',
        accrualId: 'accrual',
        details: expect.objectContaining({
          divergence: { reason: 'AMOUNT_CHANGED', gaps: [] },
        }) as object,
      }),
    ]);
    expect(lines([salary('300000')], [approved])).toEqual([
      expect.objectContaining({
        amount: '300000.00',
        isProtected: true,
        diverges: false,
        calculatedAmount: null,
      }),
    ]);
  });

  it('новый расчёт ждёт уточнения — причина остаётся в расхождении', () => {
    expect(
      lines([unclear], [stored('300000.00', { status: 'APPROVED' })]),
    ).toEqual([
      expect.objectContaining({
        state: 'CALCULATED',
        amount: '300000.00',
        gaps: [],
        diverges: true,
        calculatedAmount: null,
        details: expect.objectContaining({
          divergence: {
            reason: 'AMOUNT_CHANGED',
            gaps: ['SALARY_END_NOT_SET'],
          },
        }) as object,
      }),
    ]);
  });

  it('основание снято после утверждения — строка видна с причиной', () => {
    expect(lines([], [stored('300000.00', { status: 'APPROVED' })])).toEqual([
      expect.objectContaining({
        key: head.idempotencyKey,
        amount: '300000.00',
        diverges: true,
        details: expect.objectContaining({
          divergence: { reason: 'NO_BASIS', gaps: [] },
        }) as object,
      }),
    ]);
  });

  it('утверждённая комиссия, событие которой перенесли, остаётся одной строкой', () => {
    const key = 'commission:pp1:CLIENT_PAID:e1:2026-12';
    const awaiting = informationLine(
      { employeeId: 'e1', projectId: 'p1', projectPeriodId: 'pp1' },
      { key, kind: 'COMMISSION', state: 'AWAITING_EVENT', details: breakdown },
    );
    const approved = stored('20000.00', {
      idempotencyKey: key,
      kind: 'COMMISSION',
      status: 'APPROVED',
    });
    expect(lines([awaiting], [approved])).toEqual([
      expect.objectContaining({
        key,
        state: 'CALCULATED',
        amount: '20000.00',
        diverges: true,
        calculatedAmount: null,
        details: expect.objectContaining({
          divergence: { reason: 'NO_BASIS', gaps: [] },
        }) as object,
      }),
    ]);
  });

  it('закрытый месяц: позднее основание не начисляется, а показывается расхождением', () => {
    expect(lines([salary('90000')], [], { ...open, locked: true })).toEqual([
      expect.objectContaining({
        amount: '0.00',
        calculatedAmount: '90000.00',
        isProtected: true,
        diverges: true,
        accrualId: null,
        details: expect.objectContaining({
          divergence: { reason: 'MONTH_LOCKED', gaps: [] },
        }) as object,
      }),
    ]);
  });

  it('счётчики: люди без повторов, уточнения и ожидания — отдельно', () => {
    const awaiting = informationLine(
      { employeeId: 'e2', projectId: 'p1', projectPeriodId: 'pp1' },
      {
        key: 'commission:pp1:CLIENT_PAID:e2:2026-12',
        kind: 'COMMISSION',
        state: 'AWAITING_EVENT',
        details: breakdown,
      },
    );
    expect(runCounts(lines([unclear, awaiting], []))).toEqual({
      recipientCount: 2,
      issueCount: 1,
      awaitingCount: 1,
    });
  });
});
