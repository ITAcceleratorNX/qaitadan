import { StatusBadge, type Tone } from '../../shared/ui/Feedback';
import { RESULT_LABELS, type Prolongation } from './api';

const RESULT_TONE: Record<string, Tone> = {
  PENDING: 'info',
  EXTENDED: 'success',
  NOT_EXTENDED: 'danger',
  NOT_APPLICABLE: 'neutral',
};

/** Состояние строки: итог, блокер или просрочка — то, что требует действия, видно сразу. */
export function ResultBadge({ item }: { item: Prolongation }) {
  if (item.result === 'PENDING' && item.overdue)
    return <StatusBadge tone="danger">Просрочено</StatusBadge>;
  return (
    <StatusBadge tone={RESULT_TONE[item.result] ?? 'neutral'}>
      {RESULT_LABELS[item.result] ?? item.result}
    </StatusBadge>
  );
}
