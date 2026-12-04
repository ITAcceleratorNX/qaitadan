import type { OpenAPIObject } from '@nestjs/swagger';
import { ERRORS } from '../src/platform/errors/error-catalog';
import { type Route, describeRule } from '../test/support/routes';

const PREFIX = '/api/v1';
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

type Operation = { summary?: string; tags?: string[] };

/** Ячейка таблицы Markdown: «|» внутри текста разорвал бы строку. */
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** Сравнение без учёта локали машины: порядок одинаков везде. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Строки маршрутов по тегам OpenAPI (модулям). */
function routeGroups(
  document: OpenAPIObject,
  routes: readonly Route[],
): Map<string, string[]> {
  const rules = new Map(
    routes.map((route) => [
      `${route.method} ${route.path}`,
      describeRule(route.rule),
    ]),
  );
  const groups = new Map<string, string[]>();

  for (const [path, item] of Object.entries(document.paths)) {
    const short = path.startsWith(PREFIX) ? path.slice(PREFIX.length) : path;
    // В OpenAPI параметр — {id}, в маршрутах Nest — :id
    const routePath = short.replace(/\{(\w+)\}/g, ':$1');
    for (const method of METHODS) {
      const operation = item[method] as Operation | undefined;
      if (!operation) continue;
      const verb = method.toUpperCase();
      const rule = rules.get(`${verb} ${routePath}`) ?? 'NO RULE';
      const tag = operation.tags?.[0] ?? 'other';
      groups.set(tag, [
        ...(groups.get(tag) ?? []),
        `| \`${verb} ${routePath}\` | \`${rule}\` | ${cell(operation.summary ?? '')} |`,
      ]);
    }
  }
  return groups;
}

function errorRows(): string[] {
  return Object.entries(ERRORS)
    .sort(([a], [b]) => compare(a, b))
    .map(
      ([code, { status, message }]) =>
        `| \`${code}\` | ${status} | ${cell(message)} |`,
    );
}

/**
 * Указатель для backend/docs/api-routes.md: каждый маршрут с правилом доступа и назначением
 * из документа OpenAPI, затем все коды ошибок из каталога. Файл пишет
 * `npm run openapi -w backend` вместе с openapi.json, e2e-тест документа сверяет его с кодом.
 */
export function renderApiRoutes(
  document: OpenAPIObject,
  routes: readonly Route[],
): string {
  const groups = [...routeGroups(document, routes).entries()].sort(([a], [b]) =>
    compare(a, b),
  );
  const total = groups.reduce((sum, [, rows]) => sum + rows.length, 0);
  const errors = errorRows();

  return [
    '# API: маршруты и коды ошибок',
    '',
    'Создаётся командой `npm run openapi -w backend` вместе с `openapi.json`, вручную не редактируется: e2e-тест документа OpenAPI сверяет файл с кодом.',
    '',
    `Пути — без префикса \`${PREFIX}\`. Доступ — правило маршрута (§6 плана): \`public\` — без входа, \`authenticated\` — любой вошедший, иначе — разрешение из \`access/policy\`. Форматы, страницы и ошибки — [api.md](api.md), схемы ответов — Swagger \`/api/docs\` и \`backend/openapi.json\`.`,
    '',
    `Всего маршрутов: ${total}.`,
    '',
    ...groups.flatMap(([tag, rows]) => [
      `## ${tag}`,
      '',
      '| Маршрут | Доступ | Назначение |',
      '|---|---|---|',
      ...rows,
      '',
    ]),
    '## Коды ошибок',
    '',
    'Ответ: `{ "success": false, "error": { "code", "message", "details?", "requestId" } }`. Код стабилен, текст — для пользователя. Источник — `src/platform/errors/error-catalog.ts` и файлы модулей рядом с ним; ошибки ограничений БД переводит `constraint-errors.ts`.',
    '',
    `Всего кодов: ${errors.length}.`,
    '',
    '| Код | HTTP | Сообщение |',
    '|---|---|---|',
    ...errors,
    '',
  ].join('\n');
}
