import { z } from 'zod';
import { compare } from '../../shared/lib/decimal';
import {
  fractionDigits,
  money,
  optional,
  toDecimal,
} from '../../shared/lib/schema';

/* Тарифные интервалы сдельной ставки и проверка сумм. */

/** Объём — numeric(12,3), граница может быть нулём. */
const VOLUME = /^\d{1,9}(\.\d{1,3})?$/;

export const tierSchema = z.object({
  fromVolume: z.string(),
  toVolume: z.string(),
  fromInclusive: z.boolean(),
  toInclusive: z.boolean(),
  rate: z.string(),
});

export type TierForm = z.infer<typeof tierSchema>;

export const emptyTier = (fromVolume = '0'): TierForm => ({
  fromVolume,
  toVolume: '',
  fromInclusive: true,
  toInclusive: false,
  rate: '',
});

/** Единица работ с точностью: 0 — только целые границы. */
export type UnitRule = { id: string; name: string; quantityPrecision: number };

/** Диапазоны по длительности ролика: единица — целые секунды. */
export const SECONDS: UnitRule = {
  id: 'seconds',
  name: 'Секунды',
  quantityPrecision: 0,
};

export type Issue = (path: (string | number)[], message: string) => void;

const amount = optional(money());

export function checkMoney(value: string, path: string, issue: Issue) {
  if (!value.trim()) issue([path], 'Укажите сумму');
  else if (!amount.safeParse(value).success)
    issue([path], 'Сумма: не меньше нуля, до 2 знаков после запятой');
}

function checkVolume(
  value: string,
  path: (string | number)[],
  issue: Issue,
  unit: UnitRule | undefined,
) {
  if (!VOLUME.test(toDecimal(value))) {
    issue(path, 'Не меньше нуля, до 3 знаков после запятой');
    return;
  }
  if (unit && fractionDigits(value) > unit.quantityPrecision)
    issue(
      path,
      unit.quantityPrecision === 0
        ? `«${unit.name}» — только целые границы`
        : `«${unit.name}» — не больше ${unit.quantityPrecision} знаков после запятой`,
    );
}

/**
 * Тарифные интервалы: границы и их включённость заданы явно, интервалы не
 * пересекаются (ex_role_rate_card_tiers_no_overlap), у бесконечного нет «до включительно».
 */
export function checkTiers(
  tiers: readonly TierForm[],
  issue: Issue,
  unit: UnitRule | undefined,
) {
  if (tiers.length === 0) issue(['tiers'], 'Добавьте хотя бы один интервал');
  tiers.forEach((tier, index) => {
    const path = (field: string) => ['tiers', index, field];
    if (!tier.fromVolume.trim()) issue(path('fromVolume'), 'Укажите «от»');
    else checkVolume(tier.fromVolume, path('fromVolume'), issue, unit);
    if (tier.toVolume.trim()) {
      checkVolume(tier.toVolume, path('toVolume'), issue, unit);
      if (
        VOLUME.test(toDecimal(tier.fromVolume)) &&
        VOLUME.test(toDecimal(tier.toVolume)) &&
        compare(toDecimal(tier.toVolume), toDecimal(tier.fromVolume)) <= 0
      )
        issue(path('toVolume'), '«До» больше «от»');
    } else if (tier.toInclusive)
      issue(path('toInclusive'), 'Без верхней границы её нельзя включить');
    checkMoney(tier.rate, 'rate', (_, message) => {
      issue(path('rate'), message);
    });
  });
  const valid = tiers
    .map((tier, index) => ({ ...tier, index }))
    .filter(
      (tier) =>
        VOLUME.test(toDecimal(tier.fromVolume)) &&
        (!tier.toVolume.trim() || VOLUME.test(toDecimal(tier.toVolume))),
    )
    .sort((a, b) => compare(toDecimal(a.fromVolume), toDecimal(b.fromVolume)));
  valid.slice(1).forEach((next, i) => {
    const previous = valid[i];
    if (!previous) return;
    const order = previous.toVolume.trim()
      ? compare(toDecimal(previous.toVolume), toDecimal(next.fromVolume))
      : 1;
    if (
      order > 0 ||
      (order === 0 && previous.toInclusive && next.fromInclusive)
    )
      issue(
        ['tiers', next.index, 'fromVolume'],
        'Интервал пересекается с предыдущим',
      );
  });
}
