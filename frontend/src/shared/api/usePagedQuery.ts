import {
  keepPreviousData,
  useInfiniteQuery,
  type QueryKey,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { SENSITIVE } from './sensitive';
import { PAGE_SIZE, nextPage, type Page, type PageRequest } from './page';

/**
 * Список со страницами и кнопкой «Показать ещё». Ответ на прежний фильтр не перепишет
 * новый: у каждого фильтра свой ключ кэша, а лишний запрос отменяется.
 */
export function usePagedQuery<T, P extends Page<T> = Page<T>>(
  queryKey: QueryKey,
  fetchPage: (
    request: PageRequest,
    signal: AbortSignal,
  ) => Promise<P & Page<T>>,
  /** Защищённые данные: не держать в кэше после ухода с экрана */
  { sensitive = false }: { sensitive?: boolean } = {},
) {
  const query = useInfiniteQuery({
    ...(sensitive ? SENSITIVE : {}),
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      fetchPage({ page: pageParam, limit: PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    // Пока загружается новый фильтр, на экране остаётся прежний список
    placeholderData: keepPreviousData,
  });
  const items = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );
  return {
    items,
    /** Первая страница целиком: итоги выборки, если сервер их отдаёт */
    first: query.data?.pages[0],
    total: query.data?.pages[0]?.meta.total ?? 0,
    isPending: query.isPending,
    error: query.error,
    loadMore: () => query.fetchNextPage(),
  };
}
