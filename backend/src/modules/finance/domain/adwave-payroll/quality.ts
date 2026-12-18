import type { Tier } from '../adwave-scheme';
import {
  HUNDRED,
  ONE,
  issueLine,
  rateValue,
  valueLine,
  zeroLine,
} from './rate-value';
import type {
  ChurnState,
  ComponentLine,
  PayRules,
  QualityDecision,
  RateTerms,
} from './types';
import { MoneyDecimal } from '../../../../platform/money/money';

/** Критерии оценки в порядке формы: инициативность, запуски, креативы, коммуникация, метрики. */
export const QUALITY_CRITERIA_FIELDS = [
  'initiative',
  'launches',
  'creatives',
  'communication',
  'metrics',
] as const;
export const QUALITY_CRITERIA = QUALITY_CRITERIA_FIELDS.length;
export const QUALITY_SCORE_MAX = 3;

/**
 * Сумма баллов, если оценка полная: пять целых 0–3. Нулевой балл — заполненный.
 * null — оценки нет или хотя бы одного балла не хватает.
 */
export function qualityScore(scores: QualityDecision['scores']): number | null {
  if (!scores || scores.length !== QUALITY_CRITERIA) return null;
  let total = 0;
  for (const score of scores) {
    if (
      score == null ||
      !Number.isInteger(score) ||
      score < 0 ||
      score > QUALITY_SCORE_MAX
    )
      return null;
    total += score;
  }
  return total;
}

/** Процент шкалы качества для суммы баллов: 0–6 → 0 %, 7–9 → 50 % и т. д. из версии ставки. */
export function qualityPercent(
  tiers: readonly Tier[],
  score: number,
): string | null {
  const tier = tiers.find(
    (t) => t.lower <= score && (t.upper == null || score <= t.upper),
  );
  return tier?.percent ?? null;
}

/**
 * Бонус за качество (ТЗ 2.2 §4). Порядок проверки: уход по вине команды, явный запрет,
 * отсутствие решения, уход не по вине (50 % максимума без баллов — сумма QUALITY_LEFT),
 * тимлид (100 % максимума по решению), таргетолог (доля из шкалы по баллам).
 */
export function qualityLine(
  terms: RateTerms,
  churn: ChurnState,
  decision: QualityDecision | null,
  rules: PayRules,
): ComponentLine {
  const score = qualityScore(decision?.scores ?? null);
  const details = { score, bonus: decision?.bonus ?? null };
  if (churn === 'OUR_FAULT')
    return zeroLine(
      'QUALITY',
      'CHURN_OUR_FAULT',
      'CHURN_OUR_FAULT',
      null,
      details,
    );
  if (decision?.bonus === false)
    return zeroLine('QUALITY', 'BONUS_DENIED', 'BONUS_DENIED', null, details);
  const autoLead =
    terms.roleCode === 'TEAM_LEAD' &&
    churn === 'ACTIVE' &&
    rules.teamLeadAutoQuality;
  if (decision?.bonus == null && !autoLead)
    return issueLine(
      'QUALITY',
      'DECISION_MISSING',
      'QUALITY_DECISION_MISSING',
      details,
    );
  if (churn === 'NOT_OUR_FAULT')
    return valueLine(
      'QUALITY',
      'CHURN_NOT_OUR_FAULT',
      rateValue(terms, 'QUALITY_LEFT'),
      ONE,
      details,
    );
  const max = rateValue(terms, 'QUALITY_MAX');
  if (terms.roleCode === 'TEAM_LEAD')
    return valueLine('QUALITY', 'TEAM_LEAD_FULL', max, ONE, details);
  return scoreLine(terms, score, max, details);
}

/** Таргетолог при работающем клиенте: доля максимума из шкалы по сумме баллов. */
function scoreLine(
  terms: RateTerms,
  score: number | null,
  max: ReturnType<typeof rateValue>,
  details: { score: number | null; bonus: boolean | null },
): ComponentLine {
  if (score == null)
    return issueLine('QUALITY', 'SCORE', 'QUALITY_INCOMPLETE', details);
  const percent = qualityPercent(terms.qualityTiers, score);
  if (percent == null)
    return issueLine('QUALITY', 'SCORE', 'QUALITY_SCALE_MISSING', details);
  return valueLine(
    'QUALITY',
    'SCORE',
    max,
    new MoneyDecimal(percent).dividedBy(HUNDRED),
    { ...details, percent },
  );
}
