import { StatusBadge, type Tone } from '../../shared/ui/Feedback';

const STATE: Record<string, { label: string; tone: Tone }> = {
  NOT_CALCULATED: { label: 'Расчёта нет', tone: 'neutral' },
  CURRENT: { label: 'Актуально', tone: 'success' },
  UPDATING: { label: 'Обновляется', tone: 'info' },
  STALE: { label: 'Нужен пересчёт', tone: 'warning' },
  FAILED: { label: 'Не удалось обновить', tone: 'danger' },
  LOCKED: { label: 'Зафиксировано ведомостью', tone: 'success' },
};

/** Насколько свежи начисления: одна подпись для расчёта, ведомости и проекта. */
export function Freshness({ state }: { state: string }) {
  const { label, tone } = STATE[state] ?? { label: state, tone: 'neutral' };
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
