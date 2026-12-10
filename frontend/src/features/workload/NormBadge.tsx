import { formatQuantity } from '../../shared/lib/format';
import { StatusBadge, type Tone } from '../../shared/ui/Feedback';
import type { NormStatus, WorkloadNorm } from './api';

const STATUS: Record<NormStatus, { label: string; tone: Tone }> = {
  OK: { label: 'В норме', tone: 'success' },
  OVER_NORM: { label: 'Выше нормы', tone: 'danger' },
  UNDER_NORM: { label: 'Ниже нормы', tone: 'warning' },
  NOT_SET: { label: 'Норматив не задан', tone: 'neutral' },
  NOT_APPLICABLE: { label: 'Не применимо', tone: 'neutral' },
};

/** Значение норматива: число или диапазон. Норматив — ориентир, а не лимит. */
export function normBounds(norm: WorkloadNorm['norm']) {
  if (!norm) return '—';
  if (norm.value !== null) return formatQuantity(norm.value);
  if (norm.minValue !== null && norm.maxValue !== null)
    return `${formatQuantity(norm.minValue)}–${formatQuantity(norm.maxValue)}`;
  return '—';
}

/** Сравнение с нормативом: «В норме», «Выше нормы», «Ниже нормы», «Не задан», «Не применимо». */
export function NormBadge({ status }: { status: NormStatus }) {
  const { label, tone } = STATUS[status];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
