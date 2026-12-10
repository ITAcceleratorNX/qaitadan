import { useState, type DragEvent, type ReactNode } from 'react';

export type KanbanColumnId = 'active' | 'archived';

/** Цвет метки колонки: активное и архив у справочников, тона статусов — у остальных досок. */
export type KanbanTone =
  'active' | 'archived' | 'info' | 'warning' | 'danger' | 'neutral' | 'success';

export type KanbanColumn<T, Id extends string = KanbanColumnId> = {
  id: Id;
  title: string;
  tone: KanbanTone;
  items: T[];
};

/**
 * Доска карточек по колонкам. Колонки задаёт экран: «Действует / Архив» у справочников,
 * статусы — у задач. Без canDrag карточки не перетаскиваются.
 */
export function KanbanBoard<
  T extends { id: string },
  Id extends string = KanbanColumnId,
>({
  columns,
  renderCard,
  emptyText = 'Нет карточек',
  canDrag = false,
  onMove,
}: {
  columns: KanbanColumn<T, Id>[];
  renderCard: (item: T) => ReactNode;
  emptyText?: string;
  canDrag?: boolean;
  onMove?: (itemId: string, to: Id) => void | Promise<void>;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<Id | null>(null);

  function onDragStart(e: DragEvent, itemId: string) {
    if (!canDrag) return;
    e.dataTransfer.setData('text/plain', itemId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingId(itemId);
  }

  function onDragEnd() {
    setDraggingId(null);
    setOverColumn(null);
  }

  function onDragOver(e: DragEvent, columnId: Id) {
    if (!canDrag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOverColumn(columnId);
  }

  async function onDrop(e: DragEvent, columnId: Id) {
    if (!canDrag || !onMove) return;
    e.preventDefault();
    const itemId = e.dataTransfer.getData('text/plain');
    setDraggingId(null);
    setOverColumn(null);
    if (!itemId) return;
    const from = columns.find((c) => c.items.some((i) => i.id === itemId));
    if (!from || from.id === columnId) return;
    await onMove(itemId, columnId);
  }

  return (
    <div className="kanban" role="list">
      {columns.map((column) => (
        <section
          className={`kanban-column${overColumn === column.id ? ' drop-target' : ''}`}
          key={column.id}
          role="listitem"
          onDragOver={(e) => {
            onDragOver(e, column.id);
          }}
          onDragLeave={() => {
            setOverColumn((prev) => (prev === column.id ? null : prev));
          }}
          onDrop={(e) => void onDrop(e, column.id)}
        >
          <header className="kanban-column-head">
            <h3>
              <span className={`col-pip ${column.tone}`} />
              {column.title}
            </h3>
            <span className="col-count">{column.items.length}</span>
          </header>
          <div className="kanban-column-body">
            {column.items.length === 0 ? (
              <div className="empty-column">
                {canDrag ? 'Перетащите сюда карточку' : emptyText}
              </div>
            ) : (
              column.items.map((item) => (
                <div
                  key={item.id}
                  className={`kanban-card-wrap${draggingId === item.id ? ' is-dragging' : ''}`}
                  draggable={canDrag}
                  onDragStart={(e) => {
                    onDragStart(e, item.id);
                  }}
                  onDragEnd={onDragEnd}
                >
                  {renderCard(item)}
                </div>
              ))
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
