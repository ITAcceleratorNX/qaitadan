/**
 * Только то, что нужно для отправки ошибок. Этот модуль загружается отдельно (import()), и
 * в его файл сборки не попадают повтор сессий, отзывы и трассировка.
 */
export {
  browserApiErrorsIntegration,
  dedupeIntegration,
  eventFiltersIntegration,
  globalHandlersIntegration,
  init,
  linkedErrorsIntegration,
  setUser,
} from '@sentry/react';
