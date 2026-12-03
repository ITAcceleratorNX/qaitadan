import type { Request } from 'express';

/**
 * Шаблон маршрута (/api/v1/deals/:id), если запрос дошёл до контроллера. В метрики и отчёты
 * об ошибках идёт он, а не адрес: в адресе id и поиск по фамилии.
 */
export function routeTemplate(req: Request): string | undefined {
  const path = (req.route as { path?: unknown } | undefined)?.path;
  // На неизвестный адрес Nest отвечает 404 из маршрута-ловушки /api/v1{/*splat}
  if (typeof path !== 'string' || path.includes('*')) return undefined;
  return `${req.baseUrl}${path}`;
}
