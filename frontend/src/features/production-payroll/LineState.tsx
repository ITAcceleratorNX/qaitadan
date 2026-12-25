import { formatMoney } from '../../shared/lib/format';
import { StatusBadge, type Tone } from '../../shared/ui/Feedback';
import { useReferences } from '../references/ReferencesContext';
import type { LineState, Recipient } from './api';

const TONE: Record<LineState, Tone> = {
  CALCULATED: 'success',
  NEEDS_CLARIFICATION: 'warning',
  AWAITING_EVENT: 'info',
  NOT_APPLICABLE: 'neutral',
};

/** Состояние строки; `count` — сколько таких строк у получателя. */
export function LineStateBadge({
  state,
  count,
}: {
  state: LineState;
  count?: number;
}) {
  const { label } = useReferences();
  return (
    <StatusBadge tone={TONE[state]}>
      {label('payrollLineState', state)}
      {count !== undefined && `: ${String(count)}`}
    </StatusBadge>
  );
}

/**
 * Рассчитанная часть. Ноль — это посчитанный ноль; пока не посчитана ни одна строка, вместо
 * суммы черта (ТЗ 3.2 §7).
 */
export const calculatedTotal = ({
  calculated,
  total,
}: Pick<Recipient, 'calculated' | 'total'>) =>
  calculated > 0 ? formatMoney(total) : '—';

/** Главное о получателе: сначала то, что требует действий, потом ожидание и результат. */
export function RecipientStatus({ row }: { row: Recipient }) {
  const waiting = [
    ['NEEDS_CLARIFICATION', row.needsClarification],
    ['AWAITING_EVENT', row.awaitingEvent],
  ] as const;
  const shown = waiting.filter(([, count]) => count > 0);
  return (
    <div className="chip-list">
      {shown.map(([state, count]) => (
        <LineStateBadge key={state} state={state} count={count} />
      ))}
      {shown.length === 0 && (
        <LineStateBadge
          state={row.calculated > 0 ? 'CALCULATED' : 'NOT_APPLICABLE'}
        />
      )}
      {row.diverging > 0 && (
        <StatusBadge tone="danger">
          Расходится с утверждённой: {row.diverging}
        </StatusBadge>
      )}
    </div>
  );
}
