import { usePagedQuery } from '../../../shared/api/usePagedQuery';
import { formatDateTime, formatQuantity } from '../../../shared/lib/format';
import { LoadMore } from '../../../shared/ui/LoadMore';
import { ProtectedError } from '../../../shared/ui/QueryState';
import { useReferences } from '../../references/ReferencesContext';
import { teamApi, teamKey } from '../teamApi';

/** Прежние решения по проценту за период: источник, значение, причина и автор. */
export function PayPercentHistory({
  assignmentId,
  periodId,
}: {
  assignmentId: string;
  periodId: string;
}) {
  const { label } = useReferences();
  const { items, total, error, loadMore } = usePagedQuery(
    [...teamKey('percents'), assignmentId],
    (page, signal) => teamApi.payPercents(assignmentId, page, signal),
    { sensitive: true },
  );
  const own = items.filter((item) => item.projectPeriodId === periodId);
  if (error) return <ProtectedError error={error} />;
  if (own.length === 0) return null;
  return (
    <details className="disclosure">
      <summary>Прежние решения ({own.length})</summary>
      <ul className="plain-list">
        {own.map((item) => (
          <li key={item.id}>
            {item.source
              ? label('payPercentSource', item.source)
              : 'Как в условиях оплаты'}
            {item.percent !== null && `: ${formatQuantity(item.percent)} %`}
            <div className="muted-line">
              {item.reason} · {item.createdByName},{' '}
              {formatDateTime(item.createdAt)}
            </div>
          </li>
        ))}
      </ul>
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
    </details>
  );
}
