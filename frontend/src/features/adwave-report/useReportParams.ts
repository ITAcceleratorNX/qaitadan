import { useSearchParams } from 'react-router-dom';
import type { SortState } from '../../shared/ui/DataTable';

/**
 * Фильтры, сортировка и страница отчёта живут в адресе: после возврата из карточки
 * проекта или ведомости экран открывается таким же. У каждой вкладки свои ключи,
 * общий — только проект.
 */
export function useReportParams() {
  const [params, setParams] = useSearchParams();
  const update = (values: Record<string, string>) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values))
          if (value) next.set(key, value);
          else next.delete(key);
        return next;
      },
      { replace: true },
    );
  };
  return { get: (key: string) => params.get(key) ?? '', update };
}

export const pageOf = (value: string) =>
  /^[1-9]\d{0,5}$/.test(value) ? parseInt(value, 10) : 1;

export const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Сортировка в адресе — «margin.desc»; неизвестная колонка — исходный порядок. */
export function sortOf<K extends string>(
  value: string,
  keys: readonly K[],
  initial: { key: K; direction: 'asc' | 'desc' },
): { key: K; direction: 'asc' | 'desc' } {
  const [name, direction] = value.split('.');
  const key = keys.find((k) => k === name);
  if (!key || (direction !== 'asc' && direction !== 'desc')) return initial;
  return { key, direction };
}

export const nextSort = (sort: SortState, key: string) =>
  `${key}.${sort.key === key && sort.direction === 'desc' ? 'asc' : 'desc'}`;
