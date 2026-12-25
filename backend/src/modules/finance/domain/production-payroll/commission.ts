import type { BusinessDate } from '../../../../platform/time/business-date';
import { monthKey } from '../accruals/accrual-line';
import { financeDecimal } from '../economics-formula';
import { when, type PayrollGap, type PayrollTerm } from '../payroll-components';
import {
  informationLine,
  settledLine,
  type MonthScope,
  type Refs,
} from './payroll-line';
import type { CommissionSource, PayrollLine } from './types';

type CommissionEvent = NonNullable<PayrollTerm['commissionEvent']>;

/**
 * Комиссия менеджера сделки (ТЗ 3.2 §5): одно событие — одна строка в месяце события. До него
 * — «Ожидает события»; пока не выбраны база или событие — «Требует уточнения».
 */
export function commissionLine(
  source: CommissionSource,
  scope: MonthScope,
): PayrollLine | null {
  const [term, another] = source.terms;
  if (!term) return null;
  if (source.isProlongation && term.commissionOnProlongation === false)
    return null;
  const refs: Refs = {
    employeeId: source.employeeId,
    projectId: source.projectId,
    projectPeriodId: source.period.id,
    paymentTermId: another ? null : term.id,
  };
  const rules = another
    ? (['TERM_AMBIGUOUS'] as const)
    : missingRules(term, source);
  return rules.length > 0 || term.commissionEvent === null
    ? undecided(source, scope, refs, rules)
    : agreed(source, scope, refs, term, term.commissionEvent);
}

/**
 * Без правила неизвестен и месяц начисления: причина видна в расчёте, пока идёт период, а в
 * реестр начислений ничего не пишется.
 */
function undecided(
  source: CommissionSource,
  scope: MonthScope,
  refs: Refs,
  gaps: readonly PayrollGap[],
): PayrollLine | null {
  const current =
    source.period.from <= scope.last && source.period.to >= scope.month;
  return current
    ? informationLine(refs, {
        key: lineKey(source, 'RULE', scope),
        kind: 'COMMISSION',
        state: 'NEEDS_CLARIFICATION',
        gaps,
        details: {
          ...breakdown(source, refs),
          candidates: source.terms.map(({ id }) => id),
        },
      })
    : null;
}

function agreed(
  source: CommissionSource,
  scope: MonthScope,
  refs: Refs,
  term: PayrollTerm,
  event: CommissionEvent,
): PayrollLine | null {
  const key = lineKey(source, event, scope);
  const eventOn = eventDate(source, event);
  const details = { ...breakdown(source, refs), eventOn };
  if (eventOn === null || eventOn > scope.last)
    return source.period.from <= scope.last
      ? informationLine(refs, {
          key,
          kind: 'COMMISSION',
          state: 'AWAITING_EVENT',
          details,
        })
      : null;
  // Событие другого месяца начислено там
  if (eventOn < scope.month) return null;
  const base =
    term.commissionBase === 'CONTRACT_AMOUNT'
      ? source.contractAmount
      : (source.confirmation?.baseAmount ?? null);
  return settledLine(
    refs,
    {
      kind: 'COMMISSION',
      idempotencyKey: key,
      accrualMonth: scope.month,
      currency: term.currency,
    },
    when(base === null, 'COMMISSION_BASE_NOT_CONFIRMED'),
    () =>
      financeDecimal(base ?? '')
        .times(term.commissionPercent ?? '')
        .div(100),
    { breakdown: { ...details, baseAmount: base } },
  );
}

/** Дата события, с которым возникает право на комиссию; null — ещё не наступило. */
function eventDate(
  source: CommissionSource,
  event: CommissionEvent,
): BusinessDate | null {
  switch (event) {
    case 'CONTRACT_SIGNED':
      return source.signedOn;
    case 'PROJECT_LAUNCHED':
      // Продлённый проект уже запущен: новый период начинается по договору
      return source.isProlongation ? source.period.from : source.launchedOn;
    case 'CLIENT_PAID':
      return source.confirmation?.clientPaidOn ?? null;
  }
}

const lineKey = (
  { period, employeeId }: CommissionSource,
  event: CommissionEvent | 'RULE',
  { month }: MonthScope,
) => `commission:${period.id}:${event}:${employeeId}:${monthKey(month)}`;

function breakdown(source: CommissionSource, { paymentTermId }: Refs) {
  const term = source.terms[0];
  return {
    formula: 'base × percent / 100',
    paymentTermId: paymentTermId ?? null,
    period: { from: source.period.from, to: source.period.to },
    isProlongation: source.isProlongation,
    percent: term?.commissionPercent ?? null,
    base: term?.commissionBase ?? null,
    event: term?.commissionEvent ?? null,
    contractAmount: source.contractAmount,
    confirmation: source.confirmation,
  };
}

const missingRules = (
  term: PayrollTerm,
  { isProlongation }: CommissionSource,
): PayrollGap[] => [
  ...when(term.commissionPercent === null, 'RATE_NOT_AGREED'),
  ...when(term.commissionBase === null, 'COMMISSION_BASE_NOT_SET'),
  ...when(term.commissionEvent === null, 'COMMISSION_EVENT_NOT_SET'),
  ...when(
    isProlongation && term.commissionOnProlongation === null,
    'COMMISSION_PROLONGATION_NOT_SET',
  ),
];
