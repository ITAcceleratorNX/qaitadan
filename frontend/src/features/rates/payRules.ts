import { z } from 'zod';
import type { PaymentTermDto } from '../../shared/api/schema';
import { compare } from '../../shared/lib/decimal';
import { decimalOrNull, toDecimal } from '../../shared/lib/schema';
import type { EnumName } from '../references/ReferencesContext';
import type { Issue } from './tiers';

/* Правила оплаты: общие для условий сотрудника и базовой ставки роли. */

type Scheme = PaymentTermDto['scheme'];
type Chosen<K extends keyof PaymentTermDto> = NonNullable<PaymentTermDto[K]>;

/** Сохранённые правила: null — «не выбрано», расчёт попросит уточнить. */
export type SavedPayRules = {
  scheme: Scheme;
  rateBasis: Chosen<'rateBasis'> | null;
  payPercentSource: Chosen<'payPercentSource'> | null;
  overLimitRule: Chosen<'overLimitRule'> | null;
  commissionPercent: string | null;
  commissionBase: Chosen<'commissionBase'> | null;
  commissionEvent: Chosen<'commissionEvent'> | null;
  commissionOnProlongation: boolean | null;
};

/** Поля формы; пустая строка — «Уточнить позже». */
export const payRulesShape = {
  rateBasis: z.enum(['', 'CONTRACT_PERIOD', 'MONTH']),
  payPercentSource: z.enum([
    '',
    'NOT_APPLIED',
    'PLAN_COMPLETION',
    'VOLUME_SHARE',
    'MANUAL',
  ]),
  overLimitRule: z.enum(['', 'CAP_AT_100', 'ACTUAL']),
  commissionPercent: z.string(),
  commissionBase: z.enum(['', 'CONFIRMED_AMOUNT', 'CONTRACT_AMOUNT']),
  commissionEvent: z.enum([
    '',
    'CONTRACT_SIGNED',
    'PROJECT_LAUNCHED',
    'CLIENT_PAID',
  ]),
  commissionOnProlongation: z.enum(['', 'YES', 'NO']),
};
export type PayRulesForm = z.infer<z.ZodObject<typeof payRulesShape>>;

/** Сумма за работу целиком: ей нужны период ставки и правило процента. */
export const hasRate = (scheme: Scheme) =>
  scheme === 'PER_PROJECT' ||
  scheme === 'FIXED_PLUS_PER_PROJECT' ||
  scheme === 'MANUAL';

export const usesPercent = (source: string | null) =>
  Boolean(source) && source !== 'NOT_APPLIED';

/** Начальные значения формы: их сохраняет человек, расчёт сам ничего не подставляет. */
export const initialPayRules = (): PayRulesForm => ({
  rateBasis: 'CONTRACT_PERIOD',
  payPercentSource: 'NOT_APPLIED',
  overLimitRule: 'CAP_AT_100',
  commissionPercent: '',
  commissionBase: 'CONFIRMED_AMOUNT',
  commissionEvent: '',
  commissionOnProlongation: 'NO',
});

/** Поля другой схемы остаются начальными: пригодятся, если схему сменят в форме. */
export function savedPayRules(saved: SavedPayRules): PayRulesForm {
  const initial = initialPayRules();
  return {
    ...initial,
    ...(hasRate(saved.scheme) && {
      rateBasis: saved.rateBasis ?? '',
      payPercentSource: saved.payPercentSource ?? '',
      overLimitRule: usesPercent(saved.payPercentSource)
        ? (saved.overLimitRule ?? '')
        : initial.overLimitRule,
    }),
    ...(saved.scheme === 'COMMISSION' && {
      commissionPercent: saved.commissionPercent ?? '',
      commissionBase: saved.commissionBase ?? '',
      commissionEvent: saved.commissionEvent ?? '',
      commissionOnProlongation:
        saved.commissionOnProlongation === null
          ? ''
          : saved.commissionOnProlongation
            ? 'YES'
            : 'NO',
    }),
  };
}

export function checkPayRules(
  value: PayRulesForm & { scheme: Scheme },
  issue: Issue,
) {
  if (value.scheme !== 'COMMISSION') return;
  const percent = toDecimal(value.commissionPercent.trim());
  if (!percent) issue(['commissionPercent'], 'Укажите процент');
  else if (
    !/^\d{1,3}(\.\d{1,4})?$/.test(percent) ||
    compare(percent, '100') > 0
  )
    issue(['commissionPercent'], 'От 0 до 100, до 4 знаков после запятой');
}

/** Только правила выбранной схемы: чужие уходят как null, иначе backend откажет. */
export function payRulesBody(value: PayRulesForm & { scheme: Scheme }) {
  const rate = hasRate(value.scheme);
  const commission = value.scheme === 'COMMISSION';
  const source = rate ? value.payPercentSource || null : null;
  return {
    rateBasis: rate ? value.rateBasis || null : null,
    payPercentSource: source,
    overLimitRule: usesPercent(source) ? value.overLimitRule || null : null,
    commissionPercent: commission
      ? decimalOrNull(value.commissionPercent)
      : null,
    commissionBase: commission ? value.commissionBase || null : null,
    commissionEvent: commission ? value.commissionEvent || null : null,
    commissionOnProlongation:
      commission && value.commissionOnProlongation
        ? value.commissionOnProlongation === 'YES'
        : null,
  };
}

/** Чего не хватает для расчёта: показывается в карточке сотрудника и в реестре ставок. */
export function missingRules(saved: SavedPayRules): string[] {
  const missing = (rows: [boolean, string][]) =>
    rows.filter(([empty]) => empty).map(([, name]) => name);
  if (hasRate(saved.scheme))
    return missing([
      [!saved.rateBasis, 'период ставки'],
      [!saved.payPercentSource, 'источник процента'],
      [
        usesPercent(saved.payPercentSource) && !saved.overLimitRule,
        'правило выше 100 %',
      ],
    ]);
  if (saved.scheme !== 'COMMISSION') return [];
  return missing([
    [!saved.commissionBase, 'база комиссии'],
    [!saved.commissionEvent, 'событие комиссии'],
    [saved.commissionOnProlongation === null, 'комиссия за продление'],
  ]);
}

type Label = (name: EnumName, code: string) => string;

/** Выбранные правила одной строкой; без процента и пропусков — ничего лишнего. */
export function rulesText(saved: SavedPayRules, label: Label): string {
  const parts = hasRate(saved.scheme)
    ? [
        saved.rateBasis && label('paymentRateBasis', saved.rateBasis),
        saved.payPercentSource &&
          usesPercent(saved.payPercentSource) &&
          `Процент: ${label('payPercentSource', saved.payPercentSource)}`,
        saved.overLimitRule &&
          `Выше 100 %: ${label('overLimitRule', saved.overLimitRule)}`,
      ]
    : [
        saved.commissionBase &&
          `База: ${label('commissionBase', saved.commissionBase)}`,
        saved.commissionEvent &&
          `Событие: ${label('commissionEvent', saved.commissionEvent)}`,
        saved.commissionOnProlongation !== null &&
          (saved.commissionOnProlongation
            ? 'Начисляется за продление'
            : 'За продление не начисляется'),
      ];
  return parts.filter(Boolean).join(' · ');
}
