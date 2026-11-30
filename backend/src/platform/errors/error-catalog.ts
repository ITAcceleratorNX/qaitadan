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
  INVALID_CREDENTIALS: { status: 401, message: 'Неверный email или пароль' },
  TEMPORARY_PASSWORD_EXPIRED: {
    status: 401,
    message: 'Срок одноразового пароля истёк. Попросите выдать новый',
  },
  SESSION_EXPIRED: {
    status: 401,
    message: 'Сессия завершена. Войдите снова',
  },
  UNTRUSTED_ORIGIN: {
    status: 403,
    message: 'Запрос отправлен с неизвестного сайта',
  },
  PASSWORD_CHANGE_REQUIRED: {
    status: 403,
    message: 'Сначала смените одноразовый пароль',
  },
  FORBIDDEN: { status: 403, message: 'Недостаточно прав для этого действия' },
  CURRENT_PASSWORD_INVALID: {
    status: 422,
    message: 'Текущий пароль указан неверно',
  },
  PASSWORD_LENGTH_INVALID: {
    status: 422,
    message:
      'Пароль должен быть не короче 10 символов и не длиннее 72 байт (около 36 русских букв)',
  },
  PASSWORD_TOO_WEAK: {
    status: 422,
    message:
      'Пароль слишком простой. Придумайте фразу из нескольких случайных слов, не связанных с вами и компанией',
  },
  PASSWORD_REUSED: {
    status: 422,
    message: 'Новый пароль должен отличаться от текущего',
  },
  OWN_ACCOUNT_CHANGE_FORBIDDEN: {
    status: 422,
    message: 'Это действие нельзя выполнить со своей учётной записью',
  },
  OWN_ROLES_CHANGE_FORBIDDEN: {
    status: 422,
    message: 'Нельзя менять собственные роли. Попросите другого администратора',
  },
  STANDARD_ACCOUNT_FORBIDDEN: {
    status: 403,
    message:
      'Учётными записями тимлидов, маркетологов и исполнителей управляет только администратор',
  },
  MANAGEMENT_ACCOUNT_FORBIDDEN: {
    status: 403,
    message:
      'Учётными записями РОП, финансиста и бухгалтера управляют только CEO и операционный директор',
  },
  SERVER_ACCOUNT_FORBIDDEN: {
    status: 403,
    message:
      'Учётными записями администратора, CEO и операционного директора управляют только командой на сервере',
  },
  ACCOUNT_MANAGED_IN_APP: {
    status: 403,
    message:
      'Этой учётной записью управляют в разделе «Пользователи», а не командой на сервере',
  },
  ROLE_DIRECTIONS_REQUIRED: {
    status: 422,
    message:
      'Укажите хотя бы одно направление для РОП, тимлида, операционного маркетолога и исполнителя',
  },
  ROLE_DIRECTIONS_NOT_ALLOWED: {
    status: 422,
    message:
      'Направления указывают только РОП, тимлиду, операционному маркетологу и исполнителю',
  },
  DIRECTION_NOT_AVAILABLE: {
    status: 422,
    message:
      'Такого направления нет или оно в архиве. Выберите действующее направление',
  },
  ROLE_CLOSED: {
    status: 422,
    message:
      'Роли «Менеджер по продажам» и «Юрист» пока нельзя выдать: их доступ ещё не согласован',
  },
  EXCHANGE_RATE_EXISTS: {
    status: 409,
    message: 'Курс этой валюты на эту дату уже есть. Исправьте его',
  },
  PROJECT_ROLE_NOT_FOUND: {
    status: 422,
    message: 'Роль в проекте не найдена. Обновите страницу',
  },
  SYSTEM_REFERENCE_PROTECTED: {
    status: 422,
    message:
      'На эту запись опираются правила системы, поэтому её нельзя отправить в архив. Изменить можно название и порядок',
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
} as const satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof ERRORS;
