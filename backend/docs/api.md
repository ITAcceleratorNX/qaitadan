# Qaitadan CRM — API

Base URL: `http://localhost:3000/api/v1` (путей без версии нет)  
Swagger: `http://localhost:3000/api/docs` (только `/api/v1`; в production выключен, включается `SWAGGER_ENABLED=true`)  
HTTP-коллекции: `docs/http/auth.http`, `docs/http/directories.http`  
Приёмка: `docs/ACCEPTANCE.md`

## Формат

Успех: `{ "success": true, "data": ... }`  
Ошибка: `{ "success": false, "error": { "code", "message", "details?", "requestId" } }`  
Коды ошибок — каталог `src/platform/errors/error-catalog.ts`: `VALIDATION_FAILED` (400, `details` — список нарушений), `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `UNIQUE_VIOLATION`/`REFERENCE_VIOLATION`/`EXCLUSION_VIOLATION` (409), `CHECK_VIOLATION`/`BUSINESS_RULE_VIOLATION` (422), `PAYLOAD_TOO_LARGE` (413), `INTERNAL_ERROR` (500, без подробностей — ищите по `requestId` в логах).  
Каждый ответ содержит `X-Request-Id`.  
Auth: `Authorization: Bearer <token>`

---

## Health / Auth / Users / Meta

Каждый маршрут требует одно разрешение; без правила маршрут закрыт (403). Разрешения ролей: `src/access/policy/role-grants.ts`.

| Method | Path | Доступ | Описание |
|--------|------|--------|----------|
| GET | `/health/live` | — | Процесс отвечает |
| GET | `/health/ready` | — | БД доступна, миграции применены, экземпляр не останавливается; иначе 503 |
| POST | `/auth/login` | — | Вход: `{ accessToken, expiresInSeconds, user }` и refresh-cookie. 429 `TOO_MANY_ATTEMPTS` с `Retry-After` после 5 попыток |
| POST | `/auth/refresh` | cookie + `Origin` | Новый access-токен и новая cookie. Повтор старого токена отзывает сессию |
| POST | `/auth/logout` | JWT | Завершить текущую сессию (204), действует сразу |
| POST | `/auth/logout-all` | JWT | Завершить все сессии пользователя (204) |
| POST | `/auth/change-password` | JWT | `{ currentPassword, newPassword }`. Завершает остальные сессии и открывает новую. 422: `CURRENT_PASSWORD_INVALID`, `PASSWORD_LENGTH_INVALID`, `PASSWORD_TOO_WEAK`, `PASSWORD_REUSED` |
| GET | `/auth/me` | JWT | Текущий пользователь: `roles[]` (`{ role, directionIds }`), `employeeId`, `grants[]` (`{ permission, scope, directionIds }`, одно право может быть в нескольких областях; `directionIds: null` — во всех направлениях), `mustChangePassword`. Пока он `true`, `grants` пуст, а маршруты с разрешениями отвечают 403 `PASSWORD_CHANGE_REQUIRED` |
| POST/GET | `/users`, `/users/:id` | `users.manage` | Пользователи с уровнем `level` (см. ниже); при создании — `email`, `fullName`, `roles[]` (как в `PUT /users/:id/roles`), ответ `{ user, oneTimePassword }`: пароль создаёт система, показывает один раз, он действует 72 часа |
| PUT | `/users/:id/roles` | `users.manage` | Заменить весь набор ролей вместе с направлениями: `{ "roles": [{ "role": "TEAM_LEAD", "directionIds": ["<uuid>"] }] }`, ответ `{ user, oneTimePassword }`. Если уровень учётной записи повышается, пароль и сессии сбрасываются, иначе `oneTimePassword` — `null`. Свои роли менять нельзя (422 `OWN_ROLES_CHANGE_FORBIDDEN`) |
| POST | `/users/:id/reset-password` | `users.manage` | Новый одноразовый пароль, все сессии завершаются. Не для себя (422 `OWN_ACCOUNT_CHANGE_FORBIDDEN`) |
| POST | `/users/:id/deactivate`, `/users/:id/activate` | `users.manage` | Отключить (доступ пропадает сразу) или включить. Не для себя |
| GET | `/users/assignees` | `employees.write` | Активные CRM-пользователи для назначения менеджера |
| GET | `/meta/roles` | JWT | Все роли: `code`, `nameRu`, `purpose`, `level`, `needsDirections` |

**Уровни учётных записей** (`src/access/policy/account-level.ts`). Действует самый строгий уровень из старых и новых ролей:

| `level` | Роли | Кто управляет | Отказ |
|---|---|---|---|
| `STANDARD` | `TEAM_LEAD`, `OPERATIONS_MARKETER`, `PERFORMER` или нет ролей | `users.manage.standard` (`ADMIN`) | 403 `STANDARD_ACCOUNT_FORBIDDEN` |
| `MANAGEMENT` | `SALES_HEAD`, `FINANCIER`, `ACCOUNTANT` | `users.manage.management` (`CEO`, `OPERATIONS_DIRECTOR`) | 403 `MANAGEMENT_ACCOUNT_FORBIDDEN` |
| `SERVER` | `ADMIN`, `CEO`, `OPERATIONS_DIRECTOR` | только команды `create-user` и `manage-user` на сервере | 403 `SERVER_ACCOUNT_FORBIDDEN` |
| `CLOSED` (только у роли) | `SALES`, `LAWYER` | роль можно только снять, прав она не даёт | 422 `ROLE_CLOSED` при выдаче |

**Направления роли** (`needsDirections: true`: `SALES_HEAD`, `TEAM_LEAD`, `OPERATIONS_MARKETER`, `PERFORMER`). Этим ролям нужно хотя бы одно направление (иначе 422 `ROLE_DIRECTIONS_REQUIRED`), остальным их не указывают (422 `ROLE_DIRECTIONS_NOT_ALLOWED`). Выдать можно только действующее направление (422 `DIRECTION_NOT_AVAILABLE`). Если роль уже выдана с направлением, а его потом отправили в архив, оно у неё останется. Области `PARTICIPANT` и `SELF` от направлений не зависят.

---

## Справочники

Чтение — `catalog.read`, `employees.read` (все роли, кроме закрытых). Запись — `catalog.write`, `employees.write` (только `OPERATIONS_DIRECTOR`).

Общие правила:
- **Списки — страницами:** `page` (с 1), `limit` (до 100, по умолчанию 20), ответ — `{ items, meta: { total, page, limit } }`. Фильтры: `q` и `status=active|archived|all` (по умолчанию `active`). Исключения — уровни сложности и `enums`: у них страниц нет.
- **Суммы, количество и объёмы** — строками: `"150000.50"`, а не `150000.5`.
- **`PATCH` услуги, пакета и сотрудника** требует `version` из последнего ответа. Если запись уже изменили — 409 `CONCURRENT_MODIFICATION`. Необязательное поле очищает `null`.
- **Выбрать можно только действующую запись** (422 `…_NOT_AVAILABLE`). Уже сохранённая ссылка остаётся и после архива.
- Архив и восстановление отвечают 200. Каждое изменение пишется в журнал.

### Общие справочники `/references/*`

Чтение — `references.read` (все роли, кроме закрытых). Запись — `references.write` (только `OPERATIONS_DIRECTOR`), направления — `directions.manage` (`CEO`, `OPERATIONS_DIRECTOR`). Записи не удаляются, `code` не меняется, каждое изменение пишется в журнал.

| Справочник | Методы | Особенности |
|---|---|---|
| `work-units`, `project-roles`, `deal-loss-reasons`, `prolongation-refusal-reasons` | GET список и `:id`, POST, PATCH `:id`, POST `:id/archive` и `:id/restore` | Поля `code`, `name`, `sortOrder` (по умолчанию запись в конце). Роли в проекте из миграции нельзя отправить в архив (422 `SYSTEM_REFERENCE_PROTECTED`): на них опираются правила задач |
| `directions` | то же и GET `:id/complexity-levels` | Правила направления — поля: `color` (`#RRGGBB`), `contractNumberPrefix`, `requiresStrategySession`, `teamAssignmentMode` (`OPERATIONS_DIRECTOR` или `TEAM_LEADS`), `prolongationOwnerRoleId` (роль в проекте; в ответе — объект `prolongationOwnerRole`), `prolongationLeadDays` (1–60). Вместе с направлением создаётся шкала сложности |
| `complexity-levels` | PATCH `:id` | `name`, `criteria?`, `coefficient?` (строкой). В каждом направлении всегда пять уровней |
| `exchange-rates` | GET (`currency`, `from`, `to`), POST, PATCH `:id` | `currency` (ISO 4217, кроме KZT), `rateDate`, `rateToKzt` (строкой, до 6 знаков после точки). На валюту и дату — один курс (409 `EXCHANGE_RATE_EXISTS`), исправить можно только значение |
| `enums` | GET | Русские подписи значений: `{ employeeCategory: [{ code, labelRu }] }` |

`q` ищет по названию и коду. У курсов вместо `q` и `status` — `currency`, `from` и `to`.

### Услуги `/catalog/services` и пакеты `/catalog/packages`

GET список и `:id`, POST, PATCH `:id`, POST `:id/archive` и `:id/restore`. Фильтр `directionId` вместе с записями направления возвращает общие. `q` ищет по названию и описанию.

| Поля | Описание |
|---|---|
| Общие | `name`, `description?`, `directionId?` (`null` — все направления), `responsibleEmployeeId?` (сотрудник), `validFrom?`, `validTo?` (первый и последний день; 422 `VALID_PERIOD_INVALID`) |
| Услуга | `type` (`MONTHLY`, `ONE_TIME`), `unitPrice`, `billingUnit` (за что цена), `workScope?`, `workUnitId?`, `baseVolume?` (плановый объём; без единицы — 422 `VOLUME_UNIT_REQUIRED`) |
| Пакет | `price` (не зависит от суммы позиций), `items[]` (от 1 до 100) |
| Позиция | `source`: у `CATALOG` обязателен `serviceId`, у `MANUAL` его быть не может (422 `PACKAGE_ITEM_SERVICE_INVALID`); `name`, `unitPrice`, `quantity?` (по умолчанию `"1"`), `workScope?`, `workUnitId?`, `volume?` |

В ответе вместо `directionId`, `workUnitId` и `responsibleEmployeeId` — объекты `direction`, `workUnit`, `responsibleEmployee`. У пакета есть ещё `itemsCount` и `estimatedItemsTotal` (сумма позиций для справки), сам состав — только в карточке.

**Пакет сохраняется вместе с составом:** переданный `items` заменяет прежний целиком, отдельных действий с позициями нет. Название и цена позиции не меняются вместе с услугой.

### Сотрудники `/employees`

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/employees`, `/employees/:id` | `employees.read` | Фильтры: `category=STAFF\|FREELANCER`, `directionId` (и те, у кого направлений нет), `managerUserId` (например, команда тимлида). `q` ищет по ФИО и должности, а по email — только среди тех, чьи контакты видны |
| POST, PATCH | `/employees`, `/employees/:id` | `employees.write` | `fullName`, `category` (`FREELANCER` — внешний исполнитель), `isOrganization?` (только внешний), `specializations[]` (названия, недостающие создаются; регистр и «ё» не важны), `directionIds?` (доступа не дают), `position?`, `email?`, `phone?`, `notes?`, `managerUserId?`, `consent?` (`{ givenOn, basis, documentRef? }`). Учётная запись не создаётся |
| POST | `/employees/:id/archive`, `/restore` | `employees.write` | Архив и восстановление |
| PUT | `/employees/:id/account` | `compensation.write` | `{ userId, version }`, `userId: null` убирает связь. Пользователь видит данные этого сотрудника как свои. Внешнему исполнителю нельзя (422 `EXTERNAL_EMPLOYEE_ACCOUNT_FORBIDDEN`), одна учётная запись — один сотрудник (409 `ACCOUNT_ALREADY_LINKED`). Изменение видно в журнале доступов |
| GET | `/employees/:id/payment-terms` | `compensation.read` | История базовых условий оплаты, новые сверху. `CEO` и `OPERATIONS_DIRECTOR` видят условия всех, `SALES_HEAD` — только свои (чужие — 404) |
| POST | `/employees/:id/payment-terms` | `compensation.write` | Новые условия с даты `validFrom`: прежние заканчиваются накануне. С той же даты — 409 `PAYMENT_TERMS_EXIST` |
| PUT | `/employees/:id/payment-terms/:termId` | `compensation.write` | Исправить ошибку: заменяет схему и суммы, даты не меняются |
| POST | `/employees/:id/anonymize` | `personal_data.erase` | `{ reason }`. **Необратимо.** Только для архивной карточки (422 `EMPLOYEE_ACTIVE`). Стирает ФИО, контакты, заметки, ссылку на согласие и связь с учётной записью, в том числе в журнале. После этого карточку изменить нельзя (422 `EMPLOYEE_ANONYMIZED`) |

Скрытые поля равны `null`: `email` и `phone` — без `employees.contacts.read`; `notes`, `consent` и `account` — без `employees.notes.read`. Тимлид видит контакты сотрудников, у которых он указан ответственным менеджером. У `managerUser` видны только `id` и имя.

Поля условий оплаты зависят от `scheme`. Лишнее или недостающее поле — 422 `PAYMENT_TERMS_FIELDS_INVALID`:

| `scheme` | Поля |
|---|---|
| `FIXED` | `fixedAmount` — в месяц |
| `PER_PROJECT` | `perProjectAmount` |
| `FIXED_PLUS_PER_PROJECT` | `fixedAmount`, `perProjectAmount` |
| `PER_UNIT` | `unitRate`, `workUnitId` |
| `MANUAL` | `comment`; `fixedAmount?` — справочная сумма |

Для любой схемы можно указать `currency` (ISO 4217, по умолчанию `KZT`) и `comment`.

### Специализации, нормативы и базовые ставки

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/specializations` | `employees.read` | Страницы, `q`, `status` |
| PATCH, POST | `/specializations/:id`, `:id/archive`, `:id/restore` | `references.write` | Переименовать, архив. Специализацию с `code` изменить нельзя (422 `SYSTEM_SPECIALIZATION_PROTECTED`): на неё опираются правила задач |
| GET | `/capacity-norms` | `workload.read` | Вся история, новые сверху. Фильтры: `projectRoleId`, `employeeId`, `date` (действуют в этот день). Тимлид видит нормативы ролей и личные нормативы своей команды |
| POST | `/capacity-norms` | `references.write` | `projectRoleId?`, `employeeId?` (нужен хотя бы один), `directionId?`, `metric` (`MAX_ACTIVE_PROJECTS` — целое число, `UNITS_PER_MONTH` — вместе с `workUnitId`), `value`, `validFrom`. Прежний такой же норматив заканчивается накануне |
| GET | `/role-rate-cards` | `compensation.read` | Базовые ставки ролей: только `CEO` и `OPERATIONS_DIRECTOR`, для `SALES_HEAD` список пуст. До финансового ТЗ только просмотр |

---

## Журналы

Новые события сверху. `after` — `meta.nextAfter` из прошлого ответа (`null` — больше событий нет), `limit` — до 100 (по умолчанию 50). `actor` — кто это сделал, `null` — система или команда на сервере.

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/access-log` | `access_log.read` | Журнал доступов без финансовых значений: вход и выход, пароли, роли с направлениями, отключение, связь с карточкой сотрудника. Фильтр `userId`; `user` — чья учётная запись |
| GET | `/audit` | `audit.read` | История одной записи со всеми значениями, `entityType` и `entityId` обязательны, например `Employee`. Условия оплаты — отдельные записи: `PaymentTerm` |

Данные обезличенного сотрудника в журнале заменены на `[ERASED]`, сами события остаются.

---

## Снимки цен (для проектов)

Таблицы `project_services`, `project_packages`, `project_assignments.rate_snapshot` хранят зафиксированные значения.  
Проверка: `npm run test:e2e` (тест `price-snapshots`).

---

## Каркас следующих этапов

`/clients`, `/projects`, `/reporting/*`, `/finance/*`, `/documents` — stubs без бизнес-CRUD.
