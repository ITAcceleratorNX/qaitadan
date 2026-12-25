import type Decimal from 'decimal.js';
import type { EnumCode } from '../../../directory';
import { MoneyDecimal } from '../../../../platform/money/money';
import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { financeDecimal } from '../economics-formula';
import {
  draftLine,
  reviewLine,
  type AccrualBlockerCode,
  type AccrualLine,
  type LineHead,
} from './accrual-line';
import { pickTier, type PaymentTier } from './pick-tier';

/** Сдельные условия, закреплённые в назначении. */
export interface PieceTerm {
  readonly id: string;
  readonly scheme: EnumCode<'paymentScheme'>;
  readonly currency: string;
  readonly unitRate: string | null;
  readonly workUnitId: string | null;
  readonly tierBasis: 'VOLUME' | 'ITEM_DURATION';
  readonly tiers: readonly PaymentTier[];
}
export interface PieceInput {
  readonly acceptance: {
    readonly id: string;
    /** Бизнес-дата приёмки: строка относится к её месяцу. */
    readonly acceptedOn: BusinessDate;
    readonly workUnitId: string | null;
    readonly volume: string;
    /** Ролики версии результата: длительность каждого в секундах. */
    readonly items: readonly {
      readonly position: number;
      readonly durationSeconds: number | null;
    }[];
  };
  /** null — у приёмки нет условий: ставка «Не согласована». */
  readonly term: PieceTerm | null;
  /** Почему условий нет, если известно точнее. */
  readonly missing?: AccrualBlockerCode | null;
  /** За эту же работу выбрана ещё и ставка за проект. */
  readonly conflict?: boolean;
}

type Unit = PieceInput['acceptance']['items'][number];

/** Строка и номер ролика; null — строка за всю приёмку. */
export interface PieceLine {
  readonly unitNo: number | null;
  readonly line: AccrualLine;
}

interface Priced {
  readonly quantity: string;
  readonly rate: string;
}
type Pricing = Priced | { readonly blocker: AccrualBlockerCode };

const priceOf = (term: PieceTerm, value: Decimal): Pricing | string => {
  const choice = pickTier(term.tiers, value);
  return 'blocker' in choice ? choice : choice.tier.rate;
};

function byDuration(term: PieceTerm, durationSeconds: number | null): Pricing {
  if (durationSeconds === null) return { blocker: 'DURATION_MISSING' };
  const price = priceOf(term, new MoneyDecimal(durationSeconds));
  return typeof price === 'string' ? { quantity: '1', rate: price } : price;
}

function byVolume(term: PieceTerm, volume: string): Pricing {
  if (term.unitRate !== null) return { quantity: volume, rate: term.unitRate };
  if (term.tiers.length === 0) return { blocker: 'RATE_NOT_AGREED' };
  const price = priceOf(term, financeDecimal(volume));
  return typeof price === 'string' ? { quantity: volume, rate: price } : price;
}

/**
 * Сдельные строки за принятую работу (ТЗ финансов §4, ADR-36 п. 3): объём × ставка одной
 * строкой или, для роликов, тариф по длительности — строка на каждый ролик, чтобы ролик без
 * тарифа не держал остальные. Коэффициенты месяца и плана не применяются. Пустой список —
 * условия не сдельные.
 */
export function pieceLines(input: PieceInput): PieceLine[] {
  const { acceptance, term, missing, conflict = false } = input;
  if (term && term.scheme !== 'PER_UNIT') return [];
  const price = (unit: Unit | null, pricing: Pricing) => ({
    unitNo: unit?.position ?? null,
    line: pricedLine(input, unit, pricing, conflict),
  });
  if (!term) return [price(null, { blocker: missing ?? 'RATE_NOT_AGREED' })];
  if (term.workUnitId !== null && term.workUnitId !== acceptance.workUnitId)
    return [price(null, { blocker: 'UNIT_MISMATCH' })];
  if (term.tierBasis === 'VOLUME')
    return [price(null, byVolume(term, acceptance.volume))];
  if (acceptance.items.length === 0)
    return [price(null, { blocker: 'DURATION_MISSING' })];
  return acceptance.items.map((unit) =>
    price(unit, byDuration(term, unit.durationSeconds)),
  );
}

function pricedLine(
  { acceptance, term }: PieceInput,
  unit: Unit | null,
  pricing: Pricing,
  conflict: boolean,
): AccrualLine {
  const key = `acceptance:${acceptance.id}:PER_UNIT`;
  const head: LineHead = {
    kind: 'PER_UNIT',
    idempotencyKey: unit ? `${key}:${unit.position}` : key,
    accrualMonth: firstDayOfMonth(acceptance.acceptedOn),
    currency: term?.currency ?? 'KZT',
  };
  const breakdown = {
    formula: unit ? 'tier(durationSeconds)' : 'volume × unitRate',
    paymentTermId: term?.id ?? null,
    tierBasis: term?.tierBasis ?? null,
    acceptedOn: acceptance.acceptedOn,
    acceptedVolume: acceptance.volume,
    workUnitId: acceptance.workUnitId,
    ...unit,
  };
  const disputed = conflict ? (['RATE_CONFLICT'] as const) : [];
  if ('blocker' in pricing)
    return reviewLine(head, [pricing.blocker, ...disputed], { breakdown });
  const details = {
    quantity: pricing.quantity,
    unitRate: pricing.rate,
    breakdown,
  };
  return conflict
    ? reviewLine(head, ['RATE_CONFLICT'], details)
    : draftLine(
        head,
        financeDecimal(pricing.quantity).times(financeDecimal(pricing.rate)),
        details,
      );
}
