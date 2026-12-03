import type { BrowserOptions, Event } from '@sentry/react';

/**
 * Ошибки фронтенда в Sentry (§13.3 плана). Образ один для staging и production, поэтому DSN
 * и окружение приходят из /config.json (его отдаёт Caddy), а версия сборки — из VITE_RELEASE.
 * Без DSN SDK даже не загружается: он в отдельном файле сборки.
 */
interface RuntimeConfig {
  readonly sentryDsn?: string;
  readonly environment?: string;
}

type Sentry = typeof import('./sentry-sdk');

const MAX_MESSAGE_LENGTH = 300;

let sentry: Sentry | undefined;
let userId: string | null = null;

/** Адрес без параметров: в них бывает поиск по фамилии. */
function withoutQuery(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? url;
}

/** Первая строка сообщения: дальше бывают данные запроса. */
function firstLine(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const line = text.split('\n').find((part) => part.trim() !== '') ?? '';
  return line.trim().slice(0, MAX_MESSAGE_LENGTH);
}

/**
 * Что уходит в Sentry: тип ошибки, первая строка сообщения, стек, адрес страницы без
 * параметров и id пользователя. Заголовков, крошек и прочих данных о пользователе нет.
 */
export function scrubEvent<T extends Event>(event: T): T {
  delete event.breadcrumbs;
  delete event.extra;
  event.request = event.request?.url
    ? { url: withoutQuery(event.request.url) }
    : undefined;
  event.user = event.user?.id === undefined ? undefined : { id: event.user.id };
  if (event.message !== undefined) event.message = firstLine(event.message);
  for (const exception of event.exception?.values ?? []) {
    exception.value = firstLine(exception.value);
    for (const frame of exception.stacktrace?.frames ?? []) {
      if (frame.filename) frame.filename = withoutQuery(frame.filename);
    }
  }
  return event;
}

async function loadConfig(): Promise<RuntimeConfig> {
  try {
    const response = await fetch('/config.json', { cache: 'no-cache' });
    // Локально (vite) файла нет: вернётся index.html
    if (!response.ok) return {};
    return (await response.json()) as RuntimeConfig;
  } catch {
    return {};
  }
}

function options(sdk: Sentry, config: RuntimeConfig): BrowserOptions {
  return {
    dsn: config.sentryDsn,
    environment: config.environment || 'production',
    release: import.meta.env.VITE_RELEASE,
    // Стандартные интеграции добавляют консоль, адреса запросов, заголовки и сессии
    defaultIntegrations: false,
    integrations: [
      sdk.eventFiltersIntegration(),
      sdk.browserApiErrorsIntegration(),
      sdk.globalHandlersIntegration(),
      sdk.linkedErrorsIntegration(),
      sdk.dedupeIntegration(),
    ],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    maxBreadcrumbs: 0,
    beforeSend: (event) => scrubEvent(event),
  };
}

/** Включает отправку ошибок, если для этого окружения задан DSN. */
export async function startErrorReporting(): Promise<void> {
  const config = await loadConfig();
  if (!config.sentryDsn) return;
  const sdk = await import('./sentry-sdk');
  sdk.init(options(sdk, config));
  sdk.setUser(userId === null ? null : { id: userId });
  sentry = sdk;
}

/** Кто вошёл: к ошибке прикладывается только id. */
export function setReportedUser(id: string | null): void {
  userId = id;
  sentry?.setUser(id === null ? null : { id });
}
