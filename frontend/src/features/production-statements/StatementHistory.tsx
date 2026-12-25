import { formatDateTime } from '../../shared/lib/format';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { useReferences } from '../references/ReferencesContext';
import type { Statement } from './api';
import { useStatementEvents } from './useStatement';

/** Кто, когда и с какой версией принял решение (ТЗ 3.3 §3). */
export function StatementHistory({ statement }: { statement: Statement }) {
  const { label } = useReferences();
  const list = useStatementEvents(statement);
  if (list.error) return <ProtectedError error={list.error} />;
  if (list.isPending) return <Loading />;
  return (
    <>
      <ul className="plain-list">
        {list.items.map((event) => (
          <li key={event.id}>
            <span>
              {label('payrollStatementAction', event.action)}
              {event.reason && (
                <small className="muted-line">{event.reason}</small>
              )}
            </span>
            <span className="muted-line">
              Версия {event.revision} · {event.actorName} ·{' '}
              {formatDateTime(event.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      <LoadMore
        shown={list.items.length}
        total={list.total}
        onClick={list.loadMore}
      />
    </>
  );
}
