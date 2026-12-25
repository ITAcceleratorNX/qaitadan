import { formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { PeriodStatus } from '../accruals/format';
import { Freshness } from '../adwave-payroll/Freshness';
import { useReferences } from '../references/ReferencesContext';
import type { MonthState } from './api';

/**
 * Состояние расчёта месяца (ТЗ 3.2 §7): насколько он свежий, когда последний раз успешно
 * обновлён и сколько строк ждут действий. Нажатие на число открывает эти строки.
 */
export function MonthPanel({
  state,
  onIssues,
  onAwaiting,
}: {
  state: MonthState;
  onIssues: () => void;
  onAwaiting: () => void;
}) {
  const { run } = state;
  if (!run) return null;
  return (
    <section className="payroll-summary" aria-label="Состояние расчёта">
      <div className="payroll-summary-head">
        {state.periodStatus !== 'OPEN' ? (
          <PeriodStatus status={state.periodStatus} />
        ) : (
          <Freshness state={state.state} />
        )}
        <span className="muted-line">
          Версия {run.versionNo} · обновлено {formatDateTime(run.refreshedAt)}
        </span>
        {run.issueCount > 0 ? (
          <Button size="sm" variant="secondary" onClick={onIssues}>
            Требуют действий: {run.issueCount}
          </Button>
        ) : (
          <StatusBadge tone="success">Действий не требуется</StatusBadge>
        )}
        {run.awaitingCount > 0 && (
          <Button size="sm" variant="ghost" onClick={onAwaiting}>
            Ждут события: {run.awaitingCount}
          </Button>
        )}
      </div>
      <Attention state={state} />
      <LastChange state={state} />
    </section>
  );
}

/** Почему показанный результат ещё не последний. */
function Attention({ state }: { state: MonthState }) {
  if (state.state === 'UPDATING')
    return (
      <p className="hint" role="status">
        Учитываем изменения: {state.pendingChanges}. Суммы обновятся сами.
      </p>
    );
  if (state.state === 'FAILED')
    return (
      <p className="hint is-warning" role="alert">
        Обновить не удалось, показан последний успешный результат
        {state.errorCode && ` (код ${state.errorCode})`}.
        {state.nextAttemptAt &&
          ` Следующая попытка — ${formatDateTime(state.nextAttemptAt)}.`}
      </p>
    );
  if (state.state === 'LOCKED')
    return (
      <p className="hint">
        Утверждённые суммы не меняются. Если источник исправили позже,
        расхождение отмечено в строке, а разницу вносят поправкой в открытом
        месяце.
      </p>
    );
  return null;
}

function LastChange({ state }: { state: MonthState }) {
  const { label } = useReferences();
  const [last] = state.changes;
  if (!last) return null;
  return (
    <p className="muted-line">
      Последнее изменение:{' '}
      {[
        label('payrollChangeSource', last.source),
        last.projectName,
        last.employeeName,
        last.actorName,
        formatDateTime(last.createdAt),
      ]
        .filter(Boolean)
        .join(' · ')}
    </p>
  );
}
