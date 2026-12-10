import { FINANCE_ERRORS } from './finance-errors';
import { WORK_ERRORS } from './work-errors';
import { PROJECT_ERRORS } from './project-errors';
import { DOCUMENT_ERRORS } from './document-errors';
import { SALES_ERRORS } from './sales-errors';
import { ROLE_ERRORS } from './role-errors';
import { EMPLOYEE_ERRORS } from './employee-errors';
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
  PACKAGE_CATALOG_ITEM_REQUIRED: {
    status: 400,
    message: 'Добавьте хотя бы одну услугу из каталога',
  },
  PACKAGE_SERVICE_DUPLICATE: {
    status: 409,
    message: 'Услуга повторяется в составе пакета',
  },
  CATALOG_PRICE_PERIOD_EXISTS: {
    status: 409,
    message: 'На эту дату уже задана версия цены',
  },

  ...FINANCE_ERRORS,
  ...PROJECT_ERRORS,
  ...WORK_ERRORS,
  ...ROLE_ERRORS,
  ...EMPLOYEE_ERRORS,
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
      'Учётными записями без доступа к деньгам, ставкам и личным данным управляет только администратор',
  },
  MANAGEMENT_ACCOUNT_FORBIDDEN: {
    status: 403,
    message:
      'Учётными записями с доступом к деньгам, ставкам и личным данным управляют только CEO и операционный директор',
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
      'Укажите хотя бы одно направление: у этой роли их выбирают при выдаче',
  },
  ROLE_DIRECTIONS_NOT_ALLOWED: {
    status: 422,
    message:
      'У этой роли направления при выдаче не выбирают: где она действует, задано в самой роли',
  },
  DIRECTION_NOT_AVAILABLE: {
    status: 422,
    message:
      'Такого направления нет или оно в архиве. Выберите действующее направление',
  },
  EXCHANGE_RATE_EXISTS: {
    status: 409,
    message: 'Курс этой валюты на эту дату уже есть. Исправьте его',
  },
  PROJECT_ROLE_NOT_AVAILABLE: {
    status: 422,
    message:
      'Такой роли в проекте нет или она в архиве. Выберите действующую роль',
  },
  WORK_UNIT_NOT_AVAILABLE: {
    status: 422,
    message:
      'Такой единицы работ нет или она в архиве. Выберите действующую единицу',
  },
  WORK_QUANTITY_PRECISION_INVALID: {
    status: 422,
    message: 'Объём превышает допустимую точность единицы работ',
  },
  SERVICE_NOT_AVAILABLE: {
    status: 422,
    message: 'Такой услуги нет или она в архиве. Выберите действующую услугу',
  },
  EMPLOYEE_NOT_AVAILABLE: {
    status: 422,
    message:
      'Такого сотрудника нет или он в архиве. Выберите действующего сотрудника',
  },
  USER_NOT_AVAILABLE: {
    status: 422,
    message:
      'Такого пользователя нет или он отключён. Выберите действующего пользователя',
  },
  SPECIALIZATION_NOT_AVAILABLE: {
    status: 422,
    message:
      'Одна из специализаций в архиве. Восстановите её или укажите другую',
  },
  VALID_PERIOD_INVALID: {
    status: 422,
    message: 'Дата начала не может быть позже даты окончания',
  },
  VOLUME_UNIT_REQUIRED: {
    status: 422,
    message: 'Чтобы указать объём, выберите единицу работ',
  },
  PACKAGE_ITEM_SERVICE_INVALID: {
    status: 422,
    message:
      'Для позиции из каталога выберите услугу. У ручной позиции услуги быть не может',
  },
  SYSTEM_REFERENCE_PROTECTED: {
    status: 422,
    message:
      'На эту запись опираются правила системы, поэтому её нельзя отправить в архив. Изменить можно название и порядок',
  },
  SYSTEM_SPECIALIZATION_PROTECTED: {
    status: 422,
    message:
      'На эту специализацию опираются правила задач, поэтому изменить её нельзя',
  },
  EXTERNAL_EMPLOYEE_ACCOUNT_FORBIDDEN: {
    status: 422,
    message:
      'У внешнего исполнителя не может быть учётной записи. Если сотрудник стал внешним, сначала уберите связь с его учётной записью',
  },
  ACCOUNT_ALREADY_LINKED: {
    status: 409,
    message: 'Эта учётная запись уже связана с другим сотрудником',
  },
  ORGANIZATION_MUST_BE_EXTERNAL: {
    status: 422,
    message: 'Организация может быть только внешним исполнителем',
  },
  EMPLOYEE_ACTIVE: {
    status: 422,
    message:
      'Обезличить можно только архивную карточку. Сначала отправьте сотрудника в архив',
  },
  EMPLOYEE_ANONYMIZED: {
    status: 422,
    message: 'Данные сотрудника обезличены, поэтому карточку нельзя изменить',
  },
  PAYMENT_TERMS_EXIST: {
    status: 409,
    message:
      'Оклад или тариф этой области уже действует в указанном периоде. Выберите другую дату или область',
  },
  PAYMENT_TERMS_FIELDS_INVALID: {
    status: 422,
    message:
      'Заполните только поля выбранной схемы оплаты. Если расчёт ручной, нужен комментарий',
  },
  PAYMENT_TERMS_ASSIGNMENT_INVALID: {
    status: 422,
    message:
      'Индивидуальную ставку можно задать только действующему назначению этого сотрудника, с даты в пределах назначения и без области',
  },
  CAPACITY_NORM_EXISTS: {
    status: 409,
    message: 'Такой норматив с этой даты уже есть. Укажите другую дату',
  },
  CAPACITY_NORM_SUBJECT_REQUIRED: {
    status: 422,
    message: 'Укажите специализацию, роль в проекте или сотрудника',
  },
  CAPACITY_NORM_UNIT_INVALID: {
    status: 422,
    message:
      'Для числового объёма нужна единица работ; для количества проектов она не указывается',
  },
  CAPACITY_NORM_SCOPE_INVALID: {
    status: 422,
    message:
      'Специализация норматива должна соответствовать роли и выбранному направлению',
  },
  CAPACITY_NORM_CONTEXT_INVALID: {
    status: 422,
    message: 'Проверьте контекст, уровень и период норматива',
  },
  CAPACITY_NORM_VALUE_INVALID: {
    status: 422,
    message:
      'Задайте положительный ориентир, полный диапазон или только комментарий; число проектов должно быть целым',
  },
  BASE_RATE_EXISTS: {
    status: 409,
    message: 'Базовая ставка с этой даты уже существует в этой области',
  },
  BASE_RATE_SCOPE_INVALID: {
    status: 422,
    message: 'У старой ставки не указана специализация',
  },
  BASE_RATE_TIERS_REQUIRED: {
    status: 422,
    message: 'Для сдельной ставки задайте тарифные интервалы',
  },
  BASE_RATE_TIERS_INVALID: {
    status: 422,
    message: 'Тарифные интервалы допускаются только для сдельной схемы',
  },
  BASE_RATE_FIELDS_INVALID: {
    status: 422,
    message: 'Суммы и плановое число проектов не соответствуют выбранной схеме',
  },
  ...SALES_ERRORS,
  ...DOCUMENT_ERRORS,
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
