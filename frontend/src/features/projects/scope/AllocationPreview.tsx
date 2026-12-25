import type { ScopeItemResponse } from '../../../shared/api/schema';
import { compare, isDecimal } from '../../../shared/lib/decimal';
import { formatQuantity } from '../../../shared/lib/format';
import type { VolumeRow } from '../volumes';
import {
  allocationVolume,
  checkAllocation,
  type AllocationForm,
} from './allocation';

/** Что получится после сохранения: количество из доли, остаток позиции и конфликты. */
export function AllocationPreview({
  item,
  current,
  values,
}: {
  item: ScopeItemResponse;
  current: VolumeRow | undefined;
  values: AllocationForm;
}) {
  const volume = allocationVolume(values, item.plannedVolume ?? '0');
  // Число ещё не дописано: место подсказки сохраняется, чтобы окно не прыгало
  if (volume === null ? values.mode === 'SHARE' : !isDecimal(volume))
    return <div className="hint">Введите число — здесь появится остаток.</div>;
  const { rest, committed, belowCommitted } = checkAllocation(
    item,
    current,
    volume,
  );
  const over = rest !== null && compare(rest, '0') < 0;
  return (
    <div className={over || belowCommitted ? 'hint is-warning' : 'hint'}>
      {values.mode === 'SHARE' && volume && (
        <div>Это {formatQuantity(volume)} по договорному плану.</div>
      )}
      {current && (
        <div>
          У исполнителя принято {formatQuantity(current.accepted)}, в работе{' '}
          {formatQuantity(current.reserved)}.
        </div>
      )}
      {belowCommitted && (
        <div>План не может быть меньше {formatQuantity(committed)}.</div>
      )}
      {rest !== null &&
        (over ? (
          <div>
            Больше остатка на {formatQuantity(rest.slice(1))}: сохранится,
            только если исполнители работают в разное время.
          </div>
        ) : (
          <div>Останется нераспределённым {formatQuantity(rest)}.</div>
        ))}
    </div>
  );
}
