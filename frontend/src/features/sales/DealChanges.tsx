import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { DealFieldChangeResponse } from '../../shared/api/schema';
import {
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useReferences } from '../references/ReferencesContext';
import { DEALS_KEY, dealsApi, lossReasonsQuery } from './api';

const FIELDS: Record<string, string> = {
  title: 'Название',
  stage: 'Этап',
  status: 'Статус',
  responsibleUserId: 'Ответственный',
  directionId: 'Направление',
  amount: 'Сумма',
  contactId: 'Контакт',
  expectedCloseOn: 'Ожидаемое закрытие',
  lostReasonId: 'Причина отказа',
  lostComment: 'Комментарий к отказу',
};

/** Полная история изменений: кто, когда, что было и что стало. Только чтение. */
export function DealChanges({ dealId }: { dealId: string }) {
  const changes = useInfiniteQuery({
    queryKey: [...DEALS_KEY, dealId, 'changes'],
    queryFn: ({ pageParam, signal }) =>
      dealsApi.changes(dealId, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const value = useChangeValue();
  const items = changes.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="card-section" aria-labelledby="deal-changes">
      <h3 id="deal-changes">История изменений</h3>
      <ErrorBanner error={changes.error} />
      {changes.isPending && <Loading />}
      <ol className="history-list">
        {items.map((item) => (
          <li key={item.id}>
            <div className="history-head">
              <strong>
                {item.action === 'CREATE' ? 'Сделка создана' : 'Изменено'}
              </strong>
              <span className="muted-line">
                {formatDateTime(item.occurredAt)} ·{' '}
                {item.actorName ?? 'Система'}
              </span>
            </div>
            <ul className="change-list">
              {item.changes.map((change) => (
                <li key={change.field}>
                  <span>{FIELDS[change.field] ?? change.field}:</span>{' '}
                  {item.action !== 'CREATE' && (
                    <>
                      <s>{value(change, 'from')}</s> →{' '}
                    </>
                  )}
                  <strong>{value(change, 'to')}</strong>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {changes.hasNextPage && (
        <Button
          variant="secondary"
          loading={changes.isFetchingNextPage}
          onClick={() => void changes.fetchNextPage()}
        >
          Показать ещё
        </Button>
      )}
    </section>
  );
}

/** Значения — словами: этапы и статусы по справочнику, суммы и даты по-русски. */
function useChangeValue() {
  const { label, directions } = useReferences();
  const { data: reasons = [] } = useQuery(lossReasonsQuery);
  return (change: DealFieldChangeResponse, side: 'from' | 'to') => {
    const raw = change[side];
    if (raw === null) return '—';
    switch (change.field) {
      case 'stage':
        return label('dealStage', raw);
      case 'status':
        return label('dealStatus', raw);
      case 'responsibleUserId':
        return (side === 'from' ? change.fromLabel : change.toLabel) ?? '—';
      case 'directionId':
        return directions.find(({ id }) => id === raw)?.name ?? 'в архиве';
      case 'lostReasonId':
        return reasons.find(({ id }) => id === raw)?.name ?? 'в архиве';
      case 'amount':
        return formatMoney(raw);
      case 'expectedCloseOn':
        return formatDate(raw);
      case 'contactId':
        return 'контакт клиента';
      default:
        return raw;
    }
  };
}
