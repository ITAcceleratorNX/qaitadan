import { useQuery } from '@tanstack/react-query';
import type { DealResponse } from '../../shared/api/schema';
import { formatDateTime, formatMoney } from '../../shared/lib/format';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useReferences } from '../references/ReferencesContext';
import { DEALS_KEY, dealsApi, proposalsApi } from './api';
import { stageNumber } from './stages';

/** Этапы и отказ: дата, автор, комментарий перехода. Только чтение. */
export function DealHistory({ dealId }: { dealId: string }) {
  const { label } = useReferences();
  const { data, isPending, error } = useQuery({
    queryKey: [...DEALS_KEY, dealId, 'history'],
    queryFn: ({ signal }) => dealsApi.history(dealId, signal),
  });
  return (
    <section className="card-section" aria-labelledby="deal-history">
      <h3 id="deal-history">Этапы</h3>
      <ErrorBanner error={error} />
      {isPending ? (
        <Loading />
      ) : (
        <ol className="history-list">
          {data?.items.map((row) => {
            return (
              <li key={row.id}>
                <div className="history-head">
                  <strong>
                    {row.toStatus === 'LOST'
                      ? `Отказ на этапе ${stageNumber(row.toStage)}`
                      : row.fromStage
                        ? label('dealStage', row.toStage)
                        : 'Заявка создана'}
                  </strong>
                  <span className="muted-line">
                    {formatDateTime(row.changedAt)} · {row.changedByName}
                  </span>
                </div>
                {row.comment && <p>{row.comment}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** Согласованное финальное КП: объём и сумма, подтверждённые клиентом. */
export function ApprovedProposal({ deal }: { deal: DealResponse }) {
  const { data } = useQuery({
    queryKey: [...DEALS_KEY, deal.id, 'proposals'],
    queryFn: ({ signal }) => proposalsApi.list(deal.id, signal),
  });
  const approved = data?.find(({ id }) => id === deal.approvedProposalId);
  if (!approved) return null;
  return (
    <section className="card-section" aria-labelledby="deal-final">
      <h3 id="deal-final">Финальное КП</h3>
      <ul className="plain-list">
        {approved.items.map((item) => (
          <li key={item.id}>
            <span>{item.name}</span>
            <strong>
              {approved.sourceCalculationId
                ? (item.volume ?? 'В составе проекта')
                : formatMoney(item.totalPrice, approved.currency)}
            </strong>
          </li>
        ))}
      </ul>
      {approved.sourceCalculationId && (
        <p>
          Стоимость проекта:{' '}
          {formatMoney(approved.totalAmount, approved.currency)}
        </p>
      )}
      <p className="muted-line">
        Версия {approved.versionNo}, согласовано{' '}
        {approved.approvedAt ? formatDateTime(approved.approvedAt) : '—'}
      </p>
    </section>
  );
}
