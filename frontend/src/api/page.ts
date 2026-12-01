/** Страница списка: так отвечают все списки backend. */
export type Page<T> = {
  items: T[];
  meta: { total: number; page: number; limit: number };
};

export type PageRequest = { page: number; limit: number };

/** Больше backend за один запрос не отдаёт. */
export const MAX_PAGE_SIZE = 100;

/** Строка запроса без пустых параметров: '' или '?q=…'. */
export function toQuery(params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(name, String(value));
  }
  return query.size > 0 ? `?${query}` : '';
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
