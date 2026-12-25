import { usePagedQuery } from '../../../shared/api/usePagedQuery';
import { formatDateTime } from '../../../shared/lib/format';
import { StatusBadge, type Tone } from '../../../shared/ui/Feedback';
import { LoadMore } from '../../../shared/ui/LoadMore';
import { Loading, ProtectedError } from '../../../shared/ui/QueryState';
import { formatMonth } from '../../accruals/format';
import { useReferences } from '../../references/ReferencesContext';
import { payrollRulesApi, type RulesVersion } from './api';
import { RulesList } from './RulesList';

const TONE: Record<RulesVersion['status'], Tone> = {
  DRAFT: 'info',
  PUBLISHED: 'success',
  ARCHIVED: 'neutral',
};

/** Опубликованные и заменённые версии: кто, когда и на каком основании. */
export function RulesHistory({ directionId }: { directionId: string }) {
  const { label } = useReferences();
  const versions = usePagedQuery(
    [...payrollRulesApi.key, 'list', directionId],
    (page, signal) => payrollRulesApi.list(directionId, page, signal),
    { sensitive: true },
  );
  if (versions.error) return <ProtectedError error={versions.error} />;
  if (versions.isPending) return <Loading />;
  // Черновик показан отдельно, с действиями
  const published = versions.items.filter((v) => v.status !== 'DRAFT');
  if (published.length === 0)
    return (
      <p className="muted-line">
        Опубликованных версий нет: действуют начальные правила.
      </p>
    );
  return (
    <>
      <ol className="version-list" aria-label="Версии правил зарплаты">
        {published.map((version) => (
          <li className="item-row" key={version.id}>
            <div className="term-head">
              <strong>
                Версия {version.versionNo}:{' '}
                {formatMonth(version.effectiveMonth)} и далее
              </strong>
              <StatusBadge tone={TONE[version.status]}>
                {label('payrollRuleStatus', version.status)}
              </StatusBadge>
            </div>
            <div className="muted-line">
              Опубликовал: {version.publishedByName}
              {version.publishedAt &&
                `, ${formatDateTime(version.publishedAt)}`}
            </div>
            <div className="muted-line">Основание: {version.reason}</div>
            <details>
              <summary>Правила версии</summary>
              <RulesList rules={version.rules} />
            </details>
          </li>
        ))}
      </ol>
      <LoadMore
        shown={versions.items.length}
        total={versions.total}
        onClick={versions.loadMore}
      />
    </>
  );
}
