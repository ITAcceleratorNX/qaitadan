/** Ошибки самого запроса: повтор, размер, частота, доступность сервиса. */
export const REQUEST_ERRORS = {
  IDEMPOTENCY_KEY_REUSED: {
    status: 409,
    message:
      'Этот ключ повтора уже использован для другого запроса. Обновите страницу и повторите действие',
  },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'Слишком большой запрос' },
  TOO_MANY_ATTEMPTS: {
    status: 429,
    message: 'Слишком много попыток. Подождите и попробуйте снова',
  },
  TOO_MANY_REQUESTS: {
    status: 429,
    message: 'Слишком много запросов. Повторите позже',
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    message: 'Сервис временно недоступен. Повторите позже',
  },
} as const;
