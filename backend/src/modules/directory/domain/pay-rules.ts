import type { EnumCode } from './enum-labels';

/**
 * Правила оплаты в условиях сотрудника и в базовой ставке роли (ADR-35 п. 3).
 * null — «не выбрано»: расчёт просит уточнить, а не подставляет значение.
 */
export interface PayRules {
  readonly rateBasis: EnumCode<'paymentRateBasis'> | null;
  readonly payPercentSource: EnumCode<'payPercentSource'> | null;
  readonly overLimitRule: EnumCode<'overLimitRule'> | null;
  readonly commissionPercent: string | null;
  readonly commissionBase: EnumCode<'commissionBase'> | null;
  readonly commissionEvent: EnumCode<'commissionEvent'> | null;
  readonly commissionOnProlongation: boolean | null;
}
export type PayRulesInput = Partial<PayRules>;

type Scheme = EnumCode<'paymentScheme'>;

/** Схемы, где есть сумма за работу целиком: ей нужны период и правило процента. */
const RATE_SCHEMES: ReadonlySet<Scheme> = new Set([
  'PER_PROJECT',
  'FIXED_PLUS_PER_PROJECT',
  'MANUAL',
]);
const PERCENT = /^(?:\d{1,2}(?:\.\d{1,4})?|100(?:\.0{1,4})?)$/;

const EMPTY: PayRules = {
  rateBasis: null,
  payPercentSource: null,
  overLimitRule: null,
  commissionPercent: null,
  commissionBase: null,
  commissionEvent: null,
  commissionOnProlongation: null,
};

/** Ставка умножается на процент, поэтому нужно правило для значения выше 100 %. */
export const usesPercent = (
  source: PayRules['payPercentSource'],
): source is Exclude<EnumCode<'payPercentSource'>, 'NOT_APPLIED'> =>
  source !== null && source !== 'NOT_APPLIED';

const only = (rules: PayRules, allowed: readonly (keyof PayRules)[]) =>
  (Object.keys(EMPTY) as (keyof PayRules)[]).every(
    (key) => rules[key] === null || allowed.includes(key),
  );

/**
 * Правила, которые относятся к схеме; null — набор ей не подходит. Непереданное поле ставки
 * за работу означает прежний порядок (за договорный период, без процента), а переданный
 * null — «не выбрано».
 */
export function resolvePayRules(
  scheme: Scheme,
  input: PayRulesInput,
): PayRules | null {
  const rules: PayRules = {
    ...EMPTY,
    ...(RATE_SCHEMES.has(scheme) && {
      rateBasis: 'CONTRACT_PERIOD',
      payPercentSource: 'NOT_APPLIED',
    }),
    ...Object.fromEntries(
      (Object.keys(EMPTY) as (keyof PayRules)[]).flatMap((key) =>
        input[key] === undefined ? [] : [[key, input[key]]],
      ),
    ),
  };
  if (RATE_SCHEMES.has(scheme))
    return only(rules, [
      'rateBasis',
      'payPercentSource',
      ...(usesPercent(rules.payPercentSource)
        ? (['overLimitRule'] as const)
        : []),
    ])
      ? rules
      : null;
  if (scheme !== 'COMMISSION') return only(rules, []) ? rules : null;
  return rules.commissionPercent !== null &&
    PERCENT.test(rules.commissionPercent) &&
    only(rules, [
      'commissionPercent',
      'commissionBase',
      'commissionEvent',
      'commissionOnProlongation',
    ])
    ? rules
    : null;
}

/** Новая версия без этих полей продолжает прежние правила, если схема та же. */
export function continuePayRules(
  before: PayRules & { readonly scheme: Scheme },
  scheme: Scheme,
  input: PayRulesInput,
): PayRulesInput {
  if (before.scheme !== scheme) return input;
  const kept = Object.keys(EMPTY).map((key) => {
    const name = key as keyof PayRules;
    return [name, input[name] === undefined ? before[name] : input[name]];
  });
  const next = Object.fromEntries(kept) as PayRulesInput;
  // Процент отключили, а правило выше 100 % не передали: прежнее больше не нужно
  return usesPercent(next.payPercentSource ?? null) ||
    input.overLimitRule !== undefined
    ? next
    : { ...next, overLimitRule: null };
}
