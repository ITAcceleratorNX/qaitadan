import { z } from 'zod';
import type {
  ScopeItemResponse,
  WorkUnitResponse,
} from '../../../shared/api/schema';
import { compare, movePoint, multiply, sum } from '../../../shared/lib/decimal';
import { formatQuantity } from '../../../shared/lib/format';
import {
  decimalOrNull,
  fractionDigits,
  optional,
  positiveDecimal,
  toDecimal,
} from '../../../shared/lib/schema';
import type { VolumeRow } from '../volumes';

/* Распределение позиции: объёмом или точной долей от договорного плана (ТЗ Production 3.1 §4). */

export const allocationSchema = z.object({
  assignmentId: z.string().min(1, 'Выберите исполнителя'),
  mode: z.enum(['VOLUME', 'SHARE']),
  /** Пусто — снять распределение. До 3 знаков, как у колонки */
  plannedVolume: optional(positiveDecimal(9, 3)),
  share: z.string(),
});
export type AllocationForm = z.infer<typeof allocationSchema>;

type Unit = Pick<WorkUnitResponse, 'name' | 'quantityPrecision'>;

const SHARE = /^(?:\d{1,2}(?:\.\d{1,4})?|100(?:\.0{1,4})?)$/;

/** Объём из доли — точный: ничего не округляется. */
export const volumeOfShare = (planned: string, share: string) =>
  movePoint(multiply(planned, toDecimal(share)), -2);

/** Введённое — объём в единицах; null — снять распределение или доля ещё не введена. */
export const allocationVolume = (
  values: AllocationForm,
  planned: string,
): string | null => {
  if (values.mode === 'VOLUME') return decimalOrNull(values.plannedVolume);
  return SHARE.test(toDecimal(values.share))
    ? volumeOfShare(planned, values.share)
    : null;
};

/**
 * Доля должна дать количество, которое бывает у единицы: 7 % от 20 роликов — это 1,4
 * ролика. Молча не округляем, а просим точное количество.
 */
export const allocationSchemaFor = (planned: string, unit?: Unit) =>
  allocationSchema.superRefine((values, ctx) => {
    const issue = (path: 'share' | 'plannedVolume', message: string) => {
      ctx.addIssue({ code: 'custom', path: [path], message });
    };
    if (
      values.mode === 'SHARE' &&
      (!SHARE.test(toDecimal(values.share)) ||
        compare(toDecimal(values.share), '0') <= 0)
    ) {
      issue('share', 'Доля: больше 0 и не выше 100, до 4 знаков');
      return;
    }
    const volume = allocationVolume(values, planned);
    if (!volume || !unit || fractionDigits(volume) <= unit.quantityPrecision)
      return;
    const exact =
      unit.quantityPrecision === 0
        ? 'целое количество'
        : `не больше ${unit.quantityPrecision} знаков после запятой`;
    if (values.mode === 'SHARE')
      issue(
        'share',
        `Это ${formatQuantity(volume)}, а у единицы «${unit.name}» — ${exact}. Укажите точный объём`,
      );
    else issue('plannedVolume', `Для единицы «${unit.name}» — ${exact}`);
  });

export type AllocationCheck = {
  /** Останется нераспределённым; null — договорный остаток не виден */
  rest: string | null;
  /** Принято и в работе: меньше этого план не опустить */
  committed: string;
  belowCommitted: boolean;
};

/** Что будет после сохранения: остаток позиции и занятый работой объём исполнителя. */
export function checkAllocation(
  item: Pick<ScopeItemResponse, 'unallocatedVolume'>,
  current: Pick<VolumeRow, 'allocated' | 'accepted' | 'reserved'> | undefined,
  volume: string | null,
): AllocationCheck {
  const committed = current ? sum([current.accepted, current.reserved]) : '0';
  return {
    rest:
      item.unallocatedVolume === undefined || item.unallocatedVolume === null
        ? null
        : movePoint(
            sum([
              item.unallocatedVolume,
              current?.allocated ?? '0',
              `-${volume ?? '0'}`,
            ]),
            0,
          ),
    committed,
    belowCommitted: compare(volume ?? '0', committed) < 0,
  };
}
