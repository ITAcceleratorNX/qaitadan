import { MoneyDecimal } from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { qualityLine } from './quality';
import {
  HUNDRED,
  ONE,
  issueLine,
  rateValue,
  valueLine,
  zeroLine,
} from './rate-value';
import type {
  ComponentLine,
  Issue,
  PayRules,
  PeriodFacts,
  QualityDecision,
  RateTerms,
  ZeroReason,
} from './types';

export interface FullPeriodInput {
  readonly period: PeriodFacts;
  readonly terms: RateTerms;
  readonly quality: QualityDecision | null;
  readonly calculatedOn: BusinessDate;
  readonly rules: PayRules;
}

/**
 * Начисление роли за полный период до деления по дням и долям. amount — точная сумма
 * известных компонентов; complete = false — есть пропуски, сумма предварительная.
 */
export interface FullPeriodResult {
  readonly amount: string;
  readonly complete: boolean;
  readonly zeroReason: ZeroReason | null;
  readonly lines: readonly ComponentLine[];
  readonly issues: readonly Issue[];
}

const DEFAULT_BONUS_STEP = 3;

/**
 * Формула ТЗ 2.2 §3: фиксированная часть + TikTok + пролонгация или временная ставка +
 * качество + доля KPI + бонус каждого N-го периода клиента. Копирайтер — только процент
 * от суммы проекта.
 */
export function fullPeriodAmount(input: FullPeriodInput): FullPeriodResult {
  const { period, calculatedOn } = input;
  if (period.endsOn < period.startsOn)
    return result([], [{ code: 'PERIOD_DATES_INVALID' }]);
  if (period.startsOn > calculatedOn) return zero('PERIOD_NOT_STARTED');
  if (
    period.projectAmount != null &&
    new MoneyDecimal(period.projectAmount).isZero()
  )
    return zero('PROJECT_AMOUNT_ZERO');
  const issues: Issue[] =
    period.projectAmount == null ? [{ code: 'PROJECT_AMOUNT_MISSING' }] : [];
  const lines =
    input.terms.roleCode === 'COPYWRITER'
      ? [copywriterLine(input)]
      : projectLines(input);
  return result(lines, issues);
}

function zero(reason: ZeroReason): FullPeriodResult {
  return {
    amount: '0',
    complete: true,
    zeroReason: reason,
    lines: [],
    issues: [],
  };
}

function result(
  lines: readonly ComponentLine[],
  periodIssues: readonly Issue[],
): FullPeriodResult {
  const issues: Issue[] = [
    ...periodIssues,
    ...lines.flatMap((l) =>
      l.issue ? [{ code: l.issue, field: l.code }] : [],
    ),
  ];
  const amount = lines.reduce(
    (sum, l) => (l.amount == null ? sum : sum.plus(l.amount)),
    new MoneyDecimal(0),
  );
  return {
    amount: amount.toString(),
    complete: issues.length === 0,
    zeroReason: null,
    lines,
    issues,
  };
}

function copywriterLine({ period, terms }: FullPeriodInput): ComponentLine {
  const percent = rateValue(terms, 'PROJECT_PERCENT', 'percent');
  if (percent.kind !== 'set')
    return valueLine('PROJECT_PERCENT', 'COPYWRITER', percent);
  if (period.projectAmount == null)
    return issueLine('PROJECT_PERCENT', 'COPYWRITER', 'PROJECT_AMOUNT_MISSING');
  return valueLine(
    'PROJECT_PERCENT',
    'COPYWRITER',
    { kind: 'set', value: new MoneyDecimal(period.projectAmount) },
    percent.value.dividedBy(HUNDRED),
  );
}

function projectLines(input: FullPeriodInput): ComponentLine[] {
  const { period, terms, rules } = input;
  const ourFault = period.churn === 'OUR_FAULT';
  const keep = !ourFault || rules.ourFaultKeepsFixed;
  return [
    keep
      ? valueLine('FIXED', 'BASE', rateValue(terms, 'FIXED'))
      : zeroLine('FIXED', 'CHURN_OUR_FAULT', 'CHURN_OUR_FAULT'),
    tiktokLine(period, terms),
    renewalLine(period, terms),
    qualityLine(terms, period.churn, input.quality, rules),
    kpiLine(period, terms),
    keep
      ? bonusPeriodLine(period, terms)
      : zeroLine('THIRD_PERIOD', 'CHURN_OUR_FAULT', 'CHURN_OUR_FAULT'),
  ];
}

/** Доплата TikTok — только для услуги «Таргет + ТикТок», один раз за полный период. */
function tiktokLine(period: PeriodFacts, terms: RateTerms): ComponentLine {
  if (period.isTiktok == null)
    return issueLine('TIKTOK', 'SERVICE', 'SERVICE_MISSING');
  if (!period.isTiktok)
    return zeroLine('TIKTOK', 'SERVICE', 'SERVICE_NOT_TIKTOK');
  return valueLine('TIKTOK', 'SERVICE', rateValue(terms, 'TIKTOK'));
}

/**
 * Пролонгация или временная ставка (вместо пролонгации): клиент работает — 100 %,
 * ушёл не по вине — RENEWAL_LEFT (временная — полностью), по вине — 0.
 */
function renewalLine(period: PeriodFacts, terms: RateTerms): ComponentLine {
  if (period.isTemporary) {
    if (period.churn === 'OUR_FAULT')
      return zeroLine('TEMP_RENEWAL', 'CHURN_OUR_FAULT', 'CHURN_OUR_FAULT');
    return valueLine(
      'TEMP_RENEWAL',
      'TEMPORARY',
      rateValue(terms, 'TEMP_RENEWAL'),
    );
  }
  if (period.churn === 'OUR_FAULT')
    return zeroLine('RENEWAL', 'CHURN_OUR_FAULT', 'CHURN_OUR_FAULT');
  if (period.churn === 'NOT_OUR_FAULT')
    return valueLine(
      'RENEWAL',
      'CHURN_NOT_OUR_FAULT',
      rateValue(terms, 'RENEWAL_LEFT'),
    );
  return valueLine('RENEWAL', 'ACTIVE', rateValue(terms, 'RENEWAL'));
}

/** Доля KPI: выделенная сумма KPI × процент роли / 100. Подмена ценой проекта запрещена. */
function kpiLine(period: PeriodFacts, terms: RateTerms): ComponentLine {
  const percent = rateValue(terms, 'KPI_PERCENT', 'percent');
  if (percent.kind !== 'set') return valueLine('KPI', 'KPI', percent);
  const base =
    period.kpiAmount == null ? null : new MoneyDecimal(period.kpiAmount);
  if (!base || base.isZero())
    return zeroLine('KPI', 'KPI', 'NO_KPI_BASE', null, {
      percent: percent.value.toString(),
    });
  return valueLine(
    'KPI',
    'KPI',
    { kind: 'set', value: base },
    percent.value.dividedBy(HUNDRED),
    { percent: percent.value.toString() },
  );
}

/** Бонус каждого N-го периода клиента (3, 6, 9…). Номер — по цепочке ID клиента. */
function bonusPeriodLine(period: PeriodFacts, terms: RateTerms): ComponentLine {
  const step = terms.bonusStep ?? DEFAULT_BONUS_STEP;
  const details = { clientPeriodNo: period.clientPeriodNo, step };
  if (period.clientPeriodNo == null)
    return issueLine(
      'THIRD_PERIOD',
      'CLIENT_PERIOD',
      'CLIENT_PERIOD_AMBIGUOUS',
      details,
    );
  if (period.clientPeriodNo % step !== 0)
    return zeroLine(
      'THIRD_PERIOD',
      'CLIENT_PERIOD',
      'NOT_BONUS_PERIOD',
      null,
      details,
    );
  return valueLine(
    'THIRD_PERIOD',
    'CLIENT_PERIOD',
    rateValue(terms, 'THIRD_PERIOD'),
    ONE,
    details,
  );
}
