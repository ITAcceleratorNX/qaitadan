import type { CapacityNormResponse } from '../../shared/api/schema';
import { formatQuantity } from '../../shared/lib/format';
import { NotSet } from '../../shared/ui/Versions';
import type { EnumName } from '../references/ReferencesContext';

type Label = (name: EnumName, code: string) => string;

/** «30», «2–6» или «Не задано» (если норматив задан только комментарием). */
export function NormTarget({ norm }: { norm: CapacityNormResponse }) {
  if (norm.value !== null) return <>{formatQuantity(norm.value)}</>;
  if (norm.minValue !== null && norm.maxValue !== null)
    return (
      <>
        {formatQuantity(norm.minValue)}–{formatQuantity(norm.maxValue)}
      </>
    );
  return <NotSet />;
}

/** «Объём работ, Рилс». */
export const measureText = (norm: CapacityNormResponse, label: Label) =>
  [label('capacityMetric', norm.metric), norm.workUnit?.name]
    .filter(Boolean)
    .join(', ');

/** «Месяц» или «2 × неделя»; без периода — null. */
export function periodLabel(norm: CapacityNormResponse, label: Label) {
  if (norm.periodCount === null || norm.periodUnit === null) return null;
  const unit = label('capacityPeriodUnit', norm.periodUnit);
  return norm.periodCount === 1
    ? unit
    : `${norm.periodCount} × ${unit.toLowerCase()}`;
}

/** Кому норматив: специализация, роль в проекте или оба. */
export const subjectText = (norm: CapacityNormResponse) =>
  [norm.specialization?.name, norm.projectRole?.name]
    .filter(Boolean)
    .join(' · ') || 'Не задано';
