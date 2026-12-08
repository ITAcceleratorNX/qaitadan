import type { DealResponse } from '../../shared/api/schema';
import { formatDateTime, formatMoney } from '../../shared/lib/format';
import { type Column } from '../../shared/ui/DataTable';
import { useReferences } from '../references/ReferencesContext';
import { DealDirection, DealStageBadge } from './DealStageBadge';

/** Колонки таблицы сделок. Сумма — только тем, кому её можно видеть: иначе её нет в ответе. */
export function useDealColumns(): Column<DealResponse>[] {
  const { label } = useReferences();
  return [
    {
      key: 'deal',
      header: 'Сделка',
      render: (deal) => (
        <>
          <strong>
            №{deal.number} {deal.title}
          </strong>
          <div className="muted-line">{deal.clientName}</div>
        </>
      ),
    },
    {
      key: 'stage',
      header: 'Этап',
      render: (deal) =>
        deal.stage ? (
          <DealStageBadge
            stage={deal.stage}
            lost={deal.status === 'LOST'}
            label={label}
          />
        ) : (
          '—'
        ),
    },
    {
      key: 'direction',
      header: 'Направление',
      render: (deal) => (
        <DealDirection directionId={deal.directionId ?? null} />
      ),
    },
    {
      key: 'responsible',
      header: 'Ответственный',
      render: (deal) => deal.responsibleName ?? '—',
    },
    {
      key: 'amount',
      header: 'Сумма',
      align: 'end',
      render: (deal) => (deal.amount ? formatMoney(deal.amount) : '—'),
    },
    {
      key: 'updated',
      header: 'Изменена',
      render: (deal) => (deal.updatedAt ? formatDateTime(deal.updatedAt) : '—'),
    },
  ];
}
