/** Страница списка: так отвечают все списки backend. */
export type Page<T> = {
  items: T[];
  meta: { total: number; page: number; limit: number };
};

export type PageRequest = { page: number; limit: number };

export const PAGE_SIZE = 50;

/** Больше backend за один запрос не отдаёт. */
export const MAX_PAGE_SIZE = 100;

/** Номер следующей страницы для useInfiniteQuery; undefined — больше нет. */
export function nextPage({ meta }: Page<unknown>): number | undefined {
  return meta.page * meta.limit < meta.total ? meta.page + 1 : undefined;
}

/** Весь список, страница за страницей: для выпадающих списков. */
export async function fetchAll<T>(
  fetchPage: (request: PageRequest) => Promise<Page<T>>,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const { items: next, meta } = await fetchPage({
      page,
      limit: MAX_PAGE_SIZE,
    });
    items.push(...next);
    if (next.length === 0 || items.length >= meta.total) return items;
  }
}
