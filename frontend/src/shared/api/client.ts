import createClient, { type Middleware } from 'openapi-fetch';
import { errorFromResponse } from './errors';
import type { paths } from './schema';
import { authorizedFetch } from './session';

/** Ответ с ошибкой становится исключением ApiError: его ловят TanStack Query и формы. */
const throwOnError: Middleware = {
  async onResponse({ response }) {
    if (!response.ok) throw await errorFromResponse(response);
    return undefined;
  },
};

/**
 * Типизированный клиент API: пути, параметры и ответы — из backend/openapi.json
 * (npm run api:generate). Руками типы API не пишутся (§15.4).
 */
export const api = createClient<paths>({
  baseUrl: location.origin,
  fetch: authorizedFetch,
});
api.use(throwOnError);

/** data из конверта { success, data }. */
export async function unwrap<T>(
  request: Promise<{ data?: { data: T } }>,
): Promise<T> {
  const { data } = await request;
  if (!data) throw new Error('Пустой ответ сервера');
  return data.data;
}
