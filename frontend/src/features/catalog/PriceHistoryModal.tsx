import { useState } from 'react';
import type { Page, PageRequest } from '../../shared/api/page';
import type { CatalogPriceResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatMoney, today } from '../../shared/lib/format';
import { AsOfDate } from '../../shared/ui/AsOfDate';
import { Button } from '../../shared/ui/Button';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { OrNotSet, VersionHistory } from '../../shared/ui/Versions';
import { CATALOG_KEY, type PriceQuery } from './api';

/**
 * История клиентской цены услуги или пакета (ТЗ №3 §7.1), только чтение.
 * «Все версии» — весь список; «На дату» — версия, которую backend выбирает на день.
 */
export function PriceHistoryModal({
  title,
  subjectId,
  load,
  onClose,
}: {
  /** «Цены услуги «SMM-ведение»» */
  title: string;
  subjectId: string;
  load: (
    id: string,
    query: PriceQuery,
    page: PageRequest,
    signal: AbortSignal,
  ) => Promise<Page<CatalogPriceResponse>>;
  onClose: () => void;
}) {
  /** Пусто — все версии */
  const [date, setDate] = useState('');
  const query = date ? { date } : {};
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...CATALOG_KEY, 'prices', subjectId, query],
    (page, signal) => load(subjectId, query, page, signal),
  );

  return (
    <Modal title={title} onClose={onClose}>
      <div className="button-row">
        {date ? (
          <>
            <AsOfDate value={date} onChange={setDate} />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDate('');
              }}
            >
              Все версии
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setDate(today());
            }}
          >
            Цена на дату
          </Button>
        )}
      </div>
      <ErrorBanner error={error} />
      {isPending ? (
        <Loading />
      ) : (
        <VersionHistory
          label="История цен"
          versions={items}
          on={date || undefined}
          renderBody={({ amount }) => (
            <>
              Цена: <OrNotSet value={amount} format={formatMoney} />
            </>
          )}
        />
      )}
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Закрыть
        </Button>
      </div>
    </Modal>
  );
}
