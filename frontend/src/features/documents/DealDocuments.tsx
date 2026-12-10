import { StatusBadge } from '../../shared/ui/Feedback';
import { useReferences } from '../references/ReferencesContext';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { DealResponse } from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { DOCUMENTS_KEY, documentsApi } from './api';
import { useRecordPermission } from '../auth/useRecordPermission';
import { useRefreshDocuments } from './useRefreshDocuments';
export function DealDocuments({ deal }: { deal: DealResponse }) {
  const { label } = useReferences();
  const can = useRecordPermission();
  const refresh = useRefreshDocuments();
  const query = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'deal', deal.id],
    queryFn: ({ signal }) => documentsApi.forDeal(deal.id, signal),
  });
  const create = useMutation({
    mutationFn: () => documentsApi.create({ dealId: deal.id }),
    onSuccess: refresh,
    onError: refresh,
  });
  return (
    <section className="card-section">
      <div className="card-section-head">
        <h3>Договоры</h3>
        {can('contract.write', deal) &&
          deal.status === 'OPEN' &&
          !query.error &&
          deal.stage === 'CONTRACT_APPROVAL' &&
          !query.data?.some((c) => c.kind === 'CONTRACT') && (
            <Button
              disabled={create.isPending || query.isPending}
              onClick={() => {
                create.mutate();
              }}
            >
              Подготовить договор из финального КП
            </Button>
          )}
      </div>
      <ErrorBanner error={query.error ?? create.error} />
      {query.isPending && <Loading />}
      <ul className="plain-list">
        {query.data?.map((c) => (
          <li key={c.id}>
            <Link to={`/documents?contract=${c.id}`}>{c.number}</Link>
            <StatusBadge>{label('contractStatus', c.status)}</StatusBadge>
          </li>
        ))}
      </ul>
      {query.data?.length === 0 && <p className="hint">Договоров пока нет.</p>}
    </section>
  );
}
