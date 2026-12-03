import {
  Injectable,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { AppConfig } from '../config/app-config';

/** Сколько ждать отправки накопленных ошибок при остановке. */
const FLUSH_TIMEOUT_MS = 2000;
const MAX_MESSAGE_LENGTH = 300;

/**
 * В Sentry 11 по умолчанию собирается всё: заголовки, cookie, тела, параметры адреса,
 * данные запросов к БД и значения переменных. Выключаем каждый пункт явно.
 */
const NO_PERSONAL_DATA = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
} as const satisfies Sentry.NodeOptions['dataCollection'];

export interface ErrorContext {
  readonly requestId?: string;
  readonly userId?: string;
  /** Шаблон маршрута, без id и параметров адреса. */
  readonly route?: string;
  readonly method?: string;
}

/**
 * Первая непустая строка сообщения. Дальше Prisma и драйверы печатают аргументы запроса,
 * а в них бывают зарплаты и контакты. Полное сообщение есть в логе, его находят по requestId.
 */
export function firstLine(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const line = text.split('\n').find((part) => part.trim() !== '') ?? '';
  return line.trim().slice(0, MAX_MESSAGE_LENGTH);
}

/**
 * Что уходит в Sentry (§12.4, §13.3): тип ошибки, первая строка сообщения, стек, requestId,
 * маршрут и id пользователя. Адрес с параметрами, тело, заголовки, cookie, переменные и
 * хлебные крошки — нет.
 */
export function scrubEvent<T extends Sentry.Event>(event: T): T {
  delete event.request;
  delete event.breadcrumbs;
  delete event.extra;
  event.user = event.user?.id === undefined ? undefined : { id: event.user.id };
  if (event.message !== undefined) event.message = firstLine(event.message);
  for (const exception of event.exception?.values ?? []) {
    exception.value = firstLine(exception.value);
  }
  return event;
}

/**
 * Отправка необработанных ошибок в Sentry или совместимый сервис (GlitchTip) по SENTRY_DSN.
 * Без DSN ничего не отправляется. Трассировки нет (§13.3). Интеграции перечислены явно:
 * стандартные добавляют адреса запросов, вывод консоли и значения переменных.
 */
@Injectable()
export class ErrorReporter implements OnModuleInit, OnApplicationShutdown {
  private enabled = false;

  constructor(private readonly config: AppConfig) {}

  onModuleInit(): void {
    const { SENTRY_DSN, SENTRY_ENVIRONMENT, NODE_ENV, APP_RELEASE } =
      this.config.env;
    if (!SENTRY_DSN) return;
    Sentry.initWithoutDefaultIntegrations({
      dsn: SENTRY_DSN,
      environment: SENTRY_ENVIRONMENT ?? NODE_ENV,
      release: APP_RELEASE,
      dataCollection: NO_PERSONAL_DATA,
      // Иначе SDK ставит хук загрузки модулей и переписывает их код для трассировки
      enableRuntimeChannelInjection: false,
      maxBreadcrumbs: 0,
      integrations: [
        Sentry.eventFiltersIntegration(),
        Sentry.linkedErrorsIntegration(),
        Sentry.dedupeIntegration(),
        Sentry.contextLinesIntegration(),
        Sentry.nodeContextIntegration(),
        Sentry.onUncaughtExceptionIntegration(),
        Sentry.onUnhandledRejectionIntegration(),
      ],
      beforeSend: (event) => scrubEvent(event),
    });
    this.enabled = true;
  }

  report(error: unknown, context: ErrorContext): void {
    if (!this.enabled) return;
    const { userId, ...tags } = context;
    Sentry.captureException(error, {
      tags,
      user: userId === undefined ? undefined : { id: userId },
    });
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.enabled) return;
    this.enabled = false;
    await Sentry.close(FLUSH_TIMEOUT_MS);
  }
}
