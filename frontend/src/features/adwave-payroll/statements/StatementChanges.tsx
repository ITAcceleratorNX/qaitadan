import { useQuery } from '@tanstack/react-query';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { formatMoney } from '../../../shared/lib/format';
import { ProtectedError } from '../../../shared/ui/QueryState';
import { CHANGE, CHANGED_FIELD, statementsApi } from './api';

/**
 * Изменения версии после пересчёта (ТЗ 2.3–2.4 §5): по сотруднику — старая сумма к выплате,
 * новая, разница и что изменилось; добавленные и исключённые строки подписаны текстом.
 */
export function StatementChangesView({
  id,
  revision,
}: {
  id: string;
  revision: number;
}) {
  const changes = useQuery({
    ...SENSITIVE,
    queryKey: ['adwave-statement-changes', id, revision],
    queryFn: ({ signal }) => statementsApi.changes(id, revision, signal),
  });
  if (changes.error) return <ProtectedError error={changes.error} />;
  if (!changes.data) return null;
  const c = changes.data;
  return (
    <section className="hint" aria-label="Изменения версии">
      <strong>
        Версия {c.revision} против {c.previousRevision}: к выплате{' '}
        {c.totalBefore ? formatMoney(c.totalBefore) : '—'} →{' '}
        {formatMoney(c.totalAfter)}
        {c.delta &&
          ` (${c.delta.startsWith('-') ? '' : '+'}${formatMoney(c.delta)})`}
      </strong>
      {c.rows.length === 0 ? (
        <p className="muted-line">Суммы сотрудников не изменились.</p>
      ) : (
        <ul className="plain-list">
          {c.rows.map((r) => (
            <li key={r.employeeId}>
              <span>
                {r.employeeName} — {CHANGE[r.change] ?? r.change}:{' '}
                {r.before ? formatMoney(r.before) : '—'} →{' '}
                {r.after ? formatMoney(r.after) : '—'} (
                {r.delta.startsWith('-') ? '' : '+'}
                {formatMoney(r.delta)})
              </span>
              {r.fields.length > 0 && (
                <span className="muted-line">
                  Изменилось:{' '}
                  {r.fields.map((f) => CHANGED_FIELD[f] ?? f).join(', ')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
