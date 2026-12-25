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
  // Пока число не дописано, считать нечего
  if (volume !== null && !isDecimal(volume)) return null;
  if (values.mode === 'SHARE' && volume === null) return null;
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
