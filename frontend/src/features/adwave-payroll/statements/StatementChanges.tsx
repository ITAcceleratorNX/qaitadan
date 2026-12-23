import { useQuery } from '@tanstack/react-query';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { formatDate, formatMoney } from '../../../shared/lib/format';
import { ProtectedError } from '../../../shared/ui/QueryState';
import { formatMonth } from '../../accruals/format';
import { CHANGE_SOURCE, COMPONENT } from '../labels';
import {
  CHANGE,
  CHANGED_FIELD,
  statementsApi,
  type StatementChanges,
} from './api';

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
      {c.reasons.length > 0 && (
        <p className="muted-line">
          Основание:{' '}
          {[
            ...new Set(
              c.reasons.map((r) =>
                [CHANGE_SOURCE[r.sourceType] ?? r.sourceType, r.projectName]
                  .filter(Boolean)
                  .join(' — '),
              ),
            ),
          ].join('; ')}
        </p>
      )}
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
              {r.details.length > 0 && (
                <details className="disclosure">
                  <summary>Почему</summary>
                  <ul className="plain-list">
                    {r.details.map((d, i) => (
                      <li key={String(i)}>{detailText(d)}</li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Detail = StatementChanges['rows'][number]['details'][number];

const days = (d: Detail['daysBefore']) =>
  d
    ? `${formatDate(d.from)} — ${formatDate(d.to)}, ${String(d.days)} из ${String(d.periodDays)} дн.`
    : null;

/** Проект, роль, даты и компонент одной строкой: «было → стало». */
function detailText(d: Detail) {
  const [was, now] = [days(d.daysBefore), days(d.daysAfter)];
  const what =
    d.kind === 'SALARY'
      ? 'Оклад'
      : d.kind === 'ADJUSTMENT'
        ? `${d.code === 'PENALTY' ? 'Штраф' : 'Поправка'}: ${d.reason ?? ''}`
        : d.kind === 'COMPONENT'
          ? `за полный период, ${COMPONENT[d.code ?? ''] ?? d.code ?? ''}`
          : [
              d.month && formatMonth(d.month),
              was === now ? now : [was, now].filter(Boolean).join(' → '),
            ]
              .filter(Boolean)
              .join(', ');
  const sums = `${d.before ? formatMoney(d.before) : 'не было'} → ${d.after ? formatMoney(d.after) : 'исключено'}`;
  return `${[d.projectName, d.roleName, what].filter(Boolean).join(' · ')}: ${sums}`;
}
