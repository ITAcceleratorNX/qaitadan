import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatMoney } from '../../shared/lib/format';
import { LoadMore } from '../../shared/ui/LoadMore';
import { useReferences } from '../references/ReferencesContext';
import { productionPayrollApi, runKey, type RegistryFilter } from './api';
import { lineTitle } from './explain';

/**
 * Строки прежней версии, которых больше нет: без них уменьшение итога осталось бы без
 * объяснения. Ошибку не показываем: она уже видна в самой расшифровке.
 */
export function RemovedLines({
  runId,
  filter,
}: {
  runId: string;
  filter: RegistryFilter;
}) {
  const { label } = useReferences();
  const list = usePagedQuery(
    [...runKey(runId), 'removed', filter],
    (page, signal) =>
      productionPayrollApi.lines(
        runId,
        { ...filter, removed: true, ...page },
        signal,
      ),
    { sensitive: true },
  );
  if (list.total === 0) return null;
  return (
    <details className="disclosure">
      <summary>Больше не начисляется, строк: {list.total}</summary>
      <ul className="plain-list">
        {list.items.map((line) => (
          <li key={line.key}>
            <span>
              {[line.recipient.name, line.project?.name, lineTitle(line, label)]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <span className="muted-line">
              {line.amount === null
                ? label('payrollLineState', line.state)
                : `было ${formatMoney(line.amount)}`}
            </span>
          </li>
        ))}
      </ul>
      <LoadMore
        shown={list.items.length}
        total={list.total}
        onClick={list.loadMore}
      />
    </details>
  );
}
