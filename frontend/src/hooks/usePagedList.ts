import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api/client';
import type { Page, PageRequest } from '../api/page';

const PAGE_SIZE = 50;

/**
 * Список со страницами и кнопкой «Показать ещё». fetchPage оборачивайте в useCallback:
 * когда она меняется (другой фильтр), список загружается заново.
 */
export function usePagedList<T>(
  fetchPage: (request: PageRequest) => Promise<Page<T>>,
) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const lastRequest = useRef(0);

  /** Загружает страницы с первой по count: после правки список остаётся той же длины. */
  const load = useCallback(
    async (count: number) => {
      lastRequest.current += 1;
      const request = lastRequest.current;
      // Ответ на прежний фильтр может прийти позже нового: его пропускаем
      const isStale = () => request !== lastRequest.current;
      try {
        const loaded = await Promise.all(
          Array.from({ length: count }, (_, index) =>
            fetchPage({ page: index + 1, limit: PAGE_SIZE }),
          ),
        );
        if (isStale()) return;
        setItems(loaded.flatMap((page) => page.items));
        setTotal(loaded[0].meta.total);
        setPages(count);
        setError('');
      } catch (err) {
        if (!isStale()) setError(errorMessage(err, 'Ошибка загрузки'));
      } finally {
        if (!isStale()) setLoading(false);
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    setLoading(true);
    void load(1);
  }, [load]);

  return {
    items,
    total,
    loading,
    error,
    setError,
    reload: () => load(pages),
    loadMore: () => load(pages + 1),
  };
}
