import { useState, type DragEvent } from 'react';
import type { DealResponse } from '../../shared/api/schema';
import { sum } from '../../shared/lib/decimal';
import { formatDate, formatMoney } from '../../shared/lib/format';
import { EntityCard, CardRow } from '../../shared/ui/EntityCard';
import { useReferences } from '../references/ReferencesContext';
import { DealDirection } from './DealStageBadge';
import { useCanWriteDeal } from './useCanWriteDeal';
import { canLoseAt, DEAL_STAGES, nextStage, type DealStage } from './stages';

export type BoardMove = { deal: DealResponse; to: DealStage | 'LOST' };
type ColumnId = DealStage | 'LOST';

/** Куда эту карточку можно перетащить: следующий этап или «Отказ» на 1.1–1.7. */
function allowedTargets(deal: DealResponse): ColumnId[] {
  const stage = deal.stage as DealStage;
  if (deal.status !== 'OPEN') return [];
  const next = nextStage(stage);
  return [
    ...(next ? [next] : []),
    ...(canLoseAt(stage) ? (['LOST'] as const) : []),
  ];
}

function DealTile({ deal }: { deal: DealResponse }) {
  return (
    <EntityCard
      title={`№${String(deal.number)} ${deal.title ?? ''}`}
      direction={<DealDirection directionId={deal.directionId ?? null} />}
      archived={deal.status === 'LOST'}
      footer={<span className="muted-line">{deal.responsibleName}</span>}
    >
      <CardRow label="Клиент">{deal.clientName ?? '—'}</CardRow>
      <CardRow label="Сумма">
        {deal.amount ? formatMoney(deal.amount) : '—'}
      </CardRow>
      {deal.expectedCloseOn && (
        <CardRow label="Закрытие">{formatDate(deal.expectedCloseOn)}</CardRow>
      )}
    </EntityCard>
  );
}

/**
 * Воронка: девять колонок этапов и отдельная колонка «Отказ». Перетащить можно только
 * свою сделку и только на следующий этап или в отказ: данные для перехода спросит окно,
 * а пока API не ответил, карточка остаётся в своей колонке.
 */
export function DealBoard({
  deals,
  showLost,
  onOpen,
  onMove,
}: {
  deals: readonly DealResponse[];
  showLost: boolean;
  onOpen: (deal: DealResponse) => void;
  onMove: (move: BoardMove) => void;
}) {
  const { label } = useReferences();
  const canWriteDeal = useCanWriteDeal();
  const [dragging, setDragging] = useState<DealResponse | null>(null);
  const [over, setOver] = useState<ColumnId | null>(null);

  const columns: { id: ColumnId; title: string; items: DealResponse[] }[] = [
    ...DEAL_STAGES.map((stage) => ({
      id: stage,
      title: label('dealStage', stage),
      items: deals.filter((d) => d.status !== 'LOST' && d.stage === stage),
    })),
    ...(showLost
      ? [
          {
            id: 'LOST' as const,
            title: 'Отказ',
            items: deals.filter((d) => d.status === 'LOST'),
          },
        ]
      : []),
  ];
  const targets = dragging ? allowedTargets(dragging) : [];

  function drop(event: DragEvent, to: ColumnId) {
    event.preventDefault();
    const deal = dragging;
    setDragging(null);
    setOver(null);
    if (deal && targets.includes(to)) onMove({ deal, to });
  }

  return (
    <div className="kanban deal-board" role="list" aria-label="Воронка продаж">
      {columns.map((column) => {
        const amounts = column.items.flatMap(({ amount }) =>
          amount ? [amount] : [],
        );
        const allowed = targets.includes(column.id);
        return (
          <section
            key={column.id}
            role="listitem"
            aria-label={column.title}
            className={[
              'kanban-column',
              allowed && over === column.id ? 'drop-target' : '',
              dragging && !allowed ? 'drop-closed' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onDragOver={(event) => {
              if (!allowed) return;
              event.preventDefault();
              setOver(column.id);
            }}
            onDragLeave={() => {
              setOver((prev) => (prev === column.id ? null : prev));
            }}
            onDrop={(event) => {
              drop(event, column.id);
            }}
          >
            <header className="kanban-column-head">
              <h3>
                <span
                  className={`col-pip ${column.id === 'LOST' ? 'archived' : 'active'}`}
                />
                {column.title}
              </h3>
              <span className="col-count">{column.items.length}</span>
            </header>
            {amounts.length > 0 && (
              <div className="column-sum muted-line">
                {formatMoney(sum(amounts))}
              </div>
            )}
            <div className="kanban-column-body">
              {column.items.length === 0 ? (
                <div className="empty-column">Нет сделок</div>
              ) : (
                column.items.map((deal) => {
                  const draggable =
                    canWriteDeal(deal) && allowedTargets(deal).length > 0;
                  return (
                    <div
                      key={deal.id}
                      className={`kanban-card-wrap${dragging?.id === deal.id ? ' is-dragging' : ''}`}
                      draggable={draggable}
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', deal.id);
                        event.dataTransfer.effectAllowed = 'move';
                        setDragging(deal);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                    >
                      <button
                        type="button"
                        className="deal-tile-button"
                        onClick={() => {
                          onOpen(deal);
                        }}
                      >
                        <DealTile deal={deal} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
