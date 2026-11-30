/**
 * Единый каталог кодов ошибок API (§11.3 плана).
 *
 * - code — стабильный идентификатор: фронтенд может показывать по нему свой текст;
 * - status — HTTP-статус;
 * - message — текст для пользователя на русском, с подсказкой, что делать.
 *
 * Доменные коды (например, DEAL_LOSS_NOT_ALLOWED) добавляют PR своих модулей.
 * Файл — чистый TypeScript: его можно импортировать из domain/.
 */
export interface ErrorDefinition {
  readonly status: number;
  readonly message: string;
}

export const ERRORS = {
  INTERNAL_ERROR: {
    status: 500,
    message: 'Внутренняя ошибка сервера. Сообщите requestId в поддержку',
  },
  VALIDATION_FAILED: { status: 400, message: 'Проверьте заполнение полей' },
  BAD_REQUEST: { status: 400, message: 'Некорректный запрос' },
  UNAUTHORIZED: { status: 401, message: 'Требуется вход в систему' },
  FORBIDDEN: { status: 403, message: 'Недостаточно прав для этого действия' },
  OWN_ROLES_CHANGE_FORBIDDEN: {
    status: 422,
    message: 'Нельзя менять собственные роли. Попросите другого администратора',
  },
  PRIVILEGED_ROLES_FORBIDDEN: {
    status: 403,
    message:
      'Роли с доступом к деньгам и учётные записи с такими ролями меняют только CEO и операционный директор',
  },
  COMPENSATION_WRITE_FORBIDDEN: {
    status: 403,
    message: 'Недостаточно прав, чтобы менять ставку сотрудника',
  },
  NOT_FOUND: { status: 404, message: 'Запись не найдена' },
  CONFLICT: { status: 409, message: 'Действие конфликтует с текущими данными' },
  CONCURRENT_MODIFICATION: {
    status: 409,
    message: 'Запись изменил другой пользователь. Обновите страницу',
  },
  UNIQUE_VIOLATION: { status: 409, message: 'Такая запись уже существует' },
  REFERENCE_VIOLATION: {
    status: 409,
    message: 'Связанная запись не найдена или используется в других данных',
  },
  EXCLUSION_VIOLATION: {
    status: 409,
    message: 'Запись пересекается по срокам с существующей',
  },
  CHECK_VIOLATION: { status: 422, message: 'Данные нарушают правило системы' },
  BUSINESS_RULE_VIOLATION: {
    status: 422,
    message: 'Действие нарушает правило системы',
  },
  CURRENCY_MISMATCH: {
    status: 422,
    message: 'Нельзя складывать или сравнивать суммы в разных валютах',
  },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'Слишком большой запрос' },
  TOO_MANY_REQUESTS: {
    status: 429,
    message: 'Слишком много запросов. Повторите позже',
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    message: 'Сервис временно недоступен. Повторите позже',
  },
} as const satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof ERRORS;
