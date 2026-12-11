import type { ReactNode } from 'react';
import { ActionMenu, type MenuAction } from './ActionMenu';
import { Button } from './Button';
import { Icon } from './Icon';
import { Loading } from './QueryState';

export type Column<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** Числа и суммы — по правому краю */
  align?: 'start' | 'end';
  /** Заголовок становится кнопкой, если таблице передан onSort */
  sortable?: boolean;
};

export type SortState = { key: string; direction: 'asc' | 'desc' };

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

function HeaderCell<T>({
  column,
  sort,
  onSort,
}: {
  column: Column<T>;
  sort: SortState | undefined;
  onSort: ((key: string) => void) | undefined;
}) {
  const align = column.align === 'end' ? 'align-end' : undefined;
  if (!column.sortable || !onSort) {
    return <th className={align}>{column.header}</th>;
  }
  const active = sort?.key === column.key ? sort.direction : undefined;
  return (
    <th className={align} aria-sort={active ? ARIA_SORT[active] : 'none'}>
      <button
        className="sort-button"
        type="button"
        onClick={() => {
          onSort(column.key);
        }}
      >
        {column.header}
        <Icon
          name={
            active === 'asc'
              ? 'chevronUp'
              : active === 'desc'
                ? 'chevronDown'
                : 'sort'
          }
        />
      </button>
    </th>
  );
}

/**
 * Таблица записей. Широкая таблица прокручивается внутри своей панели, а не всей страницей.
 * Сортировку и страницы считает backend: таблица только показывает их и сообщает о выборе.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  rowClassName,
  actions,
  loading = false,
  empty,
  sort,
  onSort,
  footer,
}: {
  /** Название таблицы для диктора: «Сотрудники» */
  label: string;
  columns: Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowClassName?: (row: T) => string | undefined;
  /** Кнопки строки: только доступные пользователю */
  actions?: (row: T) => ReactNode;
  loading?: boolean;
  /** Что показать вместо пустой таблицы */
  empty: ReactNode;
  sort?: SortState;
  onSort?: (key: string) => void;
  /** Под таблицей: «Показать ещё» или страницы */
  footer?: ReactNode;
}) {
  if (loading) return <Loading />;
  if (rows.length === 0) return <>{empty}</>;

  return (
    <>
      <div className="list-panel" role="region" aria-label={label}>
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <HeaderCell
                  key={column.key}
                  column={column}
                  sort={sort}
                  onSort={onSort}
                />
              ))}
              {actions && (
                <th>
                  <span className="visually-hidden">Действия</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className={rowClassName?.(row)}>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={column.align === 'end' ? 'align-end' : undefined}
                    // На узком экране строка становится карточкой «подпись — значение»
                    data-label={column.header}
                  >
                    {column.render(row)}
                  </td>
                ))}
                {actions && <td className="actions-cell">{actions(row)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </>
  );
}

export type RowAction = MenuAction;

/** Сколько действий помещается в строку. Остальные уходят в меню «⋯». */
const INLINE_ACTIONS = 2;

/**
 * Действия строки или карточки в одну линию. Если их больше двух, на виду остаётся
 * первое обычное действие, остальные — в меню «⋯»: строка не растёт в высоту.
 */
export function RowActions({ actions }: { actions: RowAction[] }) {
  if (actions.length === 0) return null;
  const inline =
    actions.length <= INLINE_ACTIONS
      ? actions
      : actions.filter((action) => !action.danger).slice(0, 1);
  const rest = actions.filter((action) => !inline.includes(action));
  return (
    <div className="actions-row">
      {inline.map(({ label, onClick, danger }) => (
        <Button
          key={label}
          variant="ghost"
          size="sm"
          className={danger ? 'text-danger' : undefined}
          onClick={onClick}
        >
          {label}
        </Button>
      ))}
      <ActionMenu actions={rest} />
    </div>
  );
}
