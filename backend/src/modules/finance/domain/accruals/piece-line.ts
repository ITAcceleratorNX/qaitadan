import type Decimal from 'decimal.js';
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
  readonly scheme:
    'FIXED' | 'PER_PROJECT' | 'FIXED_PLUS_PER_PROJECT' | 'PER_UNIT' | 'MANUAL';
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
}

interface Priced {
  readonly amount: Decimal;
  readonly quantity: string;
  readonly unitRate: string | null;
  readonly items?: readonly unknown[];
}
type Pricing = Priced | { readonly blockers: AccrualBlockerCode[] };

function byDuration(input: PieceInput, term: PieceTerm): Pricing {
  const { items } = input.acceptance;
  if (items.length === 0) return { blockers: ['DURATION_MISSING'] };
  const blockers: AccrualBlockerCode[] = [];
  const priced = items.map((item) => {
    if (item.durationSeconds === null) {
      blockers.push('DURATION_MISSING');
      return { ...item, rate: null };
    }
    const choice = pickTier(term.tiers, new MoneyDecimal(item.durationSeconds));
    if ('blocker' in choice) {
      blockers.push(choice.blocker);
      return { ...item, rate: null };
    }
    return { ...item, rate: choice.tier.rate };
  });
  if (blockers.length > 0) return { blockers };
  return {
    amount: priced.reduce(
      (sum, item) => sum.plus(item.rate ?? 0),
      new MoneyDecimal(0),
    ),
    quantity: String(items.length),
    unitRate: null,
    items: priced,
  };
}

function byVolume(input: PieceInput, term: PieceTerm): Pricing {
  const volume = financeDecimal(input.acceptance.volume);
  let rate = term.unitRate;
  if (rate === null) {
    if (term.tiers.length === 0) return { blockers: ['RATE_NOT_AGREED'] };
    const choice = pickTier(term.tiers, volume);
    if ('blocker' in choice) return { blockers: [choice.blocker] };
    rate = choice.tier.rate;
  }
  return {
    amount: volume.times(financeDecimal(rate)),
    quantity: input.acceptance.volume,
    unitRate: rate,
  };
}

/**
 * Сдельная строка за принятую работу (ТЗ финансов §4, ADR-29 D2): объём × ставка или,
 * для роликов, тариф по длительности каждого. Коэффициент неполного месяца не применяется.
 * null — условия сотрудника не сдельные, строки за приёмку нет.
 */
export function pieceLine(input: PieceInput): AccrualLine | null {
  const { acceptance, term } = input;
  if (term && term.scheme !== 'PER_UNIT') return null;
  const head: LineHead = {
    kind: 'PER_UNIT',
    idempotencyKey: `acceptance:${acceptance.id}:PER_UNIT`,
    accrualMonth: firstDayOfMonth(acceptance.acceptedOn),
    currency: term?.currency ?? 'KZT',
  };
  const breakdown = {
    formula:
      term?.tierBasis === 'ITEM_DURATION'
        ? 'Σ tier(durationSeconds)'
        : 'volume × unitRate',
    paymentTermId: term?.id ?? null,
    tierBasis: term?.tierBasis ?? null,
    acceptedVolume: acceptance.volume,
    workUnitId: acceptance.workUnitId,
  };
  if (!term) return reviewLine(head, ['RATE_NOT_AGREED'], { breakdown });
  if (term.workUnitId !== null && term.workUnitId !== acceptance.workUnitId)
    return reviewLine(head, ['UNIT_MISMATCH'], { breakdown });
  const pricing =
    term.tierBasis === 'ITEM_DURATION'
      ? byDuration(input, term)
      : byVolume(input, term);
  if ('blockers' in pricing) {
    const [first = 'RATE_NOT_AGREED', ...rest] = pricing.blockers;
    return reviewLine(head, [first, ...rest], { breakdown });
  }
  return draftLine(head, pricing.amount, {
    quantity: pricing.quantity,
    unitRate: pricing.unitRate,
    breakdown: { ...breakdown, items: pricing.items ?? null },
  });
}
