import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';

/**
 * Объём позиции периода по одному назначению и по позиции целиком (ADR-28, план задач D2).
 * Количества — строки, чтобы не терять точность; `null` плана означает «не задан».
 */
export interface VolumeFigures {
  /** Договорный план позиции. */
  readonly contractPlan: string | null;
  /** Персональный план назначения (строка распределения). */
  readonly allocated: string | null;
  /** Принято по назначению. */
  readonly accepted: string;
  /** Резерв незакрытых задач назначения. */
  readonly reserved: string;
  /** Принято по позиции всеми назначениями. */
  readonly acceptedAll: string;
  /** Резерв незакрытых задач позиции всеми назначениями. */
  readonly reservedAll: string;
}

export interface VolumeBalance {
  readonly contractPlan: string | null;
  readonly allocated: string | null;
  readonly accepted: string;
  readonly reserved: string;
  /** Персональный план минус принятое; `null` без плана. */
  readonly executionRemainder: string | null;
  /** Сколько ещё можно поставить в задачи с учётом обоих уровней, не меньше нуля. */
  readonly available: string;
  /** Процент исполнения: принято / план × 100, только при плане больше нуля. */
  readonly completionPercent: string | null;
}

const dec = (value: string | null) => new MoneyDecimal(value ?? 0);

export function volumeBalance(f: VolumeFigures): VolumeBalance {
  const allocated = dec(f.allocated);
  const own = allocated.sub(f.accepted).sub(f.reserved);
  const item = dec(f.contractPlan).sub(f.acceptedAll).sub(f.reservedAll);
  const available = MoneyDecimal.max(0, MoneyDecimal.min(own, item));
  return {
    contractPlan: f.contractPlan,
    allocated: f.allocated,
    accepted: new MoneyDecimal(f.accepted).toString(),
    reserved: new MoneyDecimal(f.reserved).toString(),
    executionRemainder:
      f.allocated === null ? null : allocated.sub(f.accepted).toString(),
    available: available.toString(),
    completionPercent:
      f.allocated !== null && allocated.gt(0)
        ? new MoneyDecimal(f.accepted)
            .div(allocated)
            .mul(100)
            .toDecimalPlaces(1)
            .toString()
        : null,
  };
}

/**
 * Можно ли зарезервировать ещё `extra` единиц. Фигуры не должны включать резерв самой
 * изменяемой задачи. Сначала личный план назначения, затем договорный план позиции:
 * последовательная замена даёт двум назначениям один и тот же объём (ADR-23).
 */
export function assertReservable(f: VolumeFigures, extra: string) {
  if (f.allocated === null || dec(f.allocated).lte(0))
    throw new DomainError('TASK_ALLOCATION_REQUIRED');
  if (new MoneyDecimal(f.accepted).add(f.reserved).add(extra).gt(f.allocated))
    throw new DomainError('TASK_VOLUME_OVER_ALLOCATION', {
      available: MoneyDecimal.max(
        0,
        dec(f.allocated).sub(f.accepted).sub(f.reserved),
      ).toString(),
    });
  if (
    new MoneyDecimal(f.acceptedAll)
      .add(f.reservedAll)
      .add(extra)
      .gt(dec(f.contractPlan))
  )
    throw new DomainError('TASK_VOLUME_OVER_CONTRACT', {
      available: MoneyDecimal.max(
        0,
        dec(f.contractPlan).sub(f.acceptedAll).sub(f.reservedAll),
      ).toString(),
    });
}

/**
 * Какую часть плана можно передать другому: без принятого и без объёма незакрытых задач.
 * Задачи исполнителя сами не меняют — их переназначают отдельно (ТЗ Production 3.1 §4).
 */
export const transferableVolume = (
  f: Pick<VolumeFigures, 'allocated' | 'accepted' | 'reserved'>,
): string =>
  MoneyDecimal.max(
    0,
    dec(f.allocated).sub(f.accepted).sub(f.reserved),
  ).toString();

/** План прежнего исполнителя после передачи `volume`; null — плана не осталось. */
export function planAfterHandover(
  f: Pick<VolumeFigures, 'allocated' | 'accepted' | 'reserved'>,
  volume: string,
): string | null {
  const available = transferableVolume(f);
  if (new MoneyDecimal(volume).gt(available))
    throw new DomainError('ASSIGNMENT_HANDOVER_OVER_REMAINDER', { available });
  const rest = dec(f.allocated).sub(volume);
  return rest.isZero() ? null : rest.toString();
}

/**
 * Персональный план нельзя опустить ниже принятого и поставленного в работу (ADR-28 D2):
 * иначе задачи назначения превысили бы план задним числом. `null` — строка без плана.
 */
export function assertAllocationCovers(
  f: Pick<VolumeFigures, 'accepted' | 'reserved'>,
  planned: string | null,
) {
  const committed = new MoneyDecimal(f.accepted).add(f.reserved);
  if (committed.gt(0) && dec(planned).lt(committed))
    throw new DomainError('PROJECT_SCOPE_BELOW_COMMITTED', {
      committed: committed.toString(),
    });
}
