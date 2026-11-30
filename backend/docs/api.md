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
Скрытые поля сотрудника равны `null`: ставка (`baseRate`, `rateUnit`) — без `compensation.read`, `email` и `phone` — без `employees.contacts.read`, `notes` — без `employees.notes.read`. Тимлид видит контакты сотрудников, у которых он указан в `managerUserId`.  
Ставку можно менять только с `compensation.write`, иначе 403 `COMPENSATION_WRITE_FORBIDDEN`.  
Списки: `q`, `status=active|archived|all` (default `active`).  
Сотрудники: ещё `category=STAFF|FREELANCER`; `q` ищет по ФИО и должности, а по email — только среди тех, чьи контакты видны.

### Общие справочники `/references/*`

Чтение — `references.read` (все роли, кроме закрытых). Запись — `references.write` (только `OPERATIONS_DIRECTOR`), направления — `directions.manage` (`CEO`, `OPERATIONS_DIRECTOR`). Записи не удаляются, `code` не меняется, каждое изменение пишется в журнал.

| Справочник | Методы | Особенности |
|---|---|---|
| `work-units`, `project-roles`, `deal-loss-reasons`, `prolongation-refusal-reasons` | GET список и `:id`, POST, PATCH `:id`, POST `:id/archive` и `:id/restore` | Поля `code`, `name`, `sortOrder` (по умолчанию запись в конце). Роли в проекте из миграции нельзя отправить в архив (422 `SYSTEM_REFERENCE_PROTECTED`): на них опираются правила задач |
| `directions` | то же и GET `:id/complexity-levels` | Правила направления — поля: `color` (`#RRGGBB`), `contractNumberPrefix`, `requiresStrategySession`, `teamAssignmentMode` (`OPERATIONS_DIRECTOR` или `TEAM_LEADS`), `prolongationOwnerRoleId` (роль в проекте; в ответе — объект `prolongationOwnerRole`), `prolongationLeadDays` (1–60). Вместе с направлением создаётся шкала сложности |
| `complexity-levels` | PATCH `:id` | `name`, `criteria?`, `coefficient?` (строкой). В каждом направлении всегда пять уровней |
| `exchange-rates` | GET (`currency`, `from`, `to`), POST, PATCH `:id` | `currency` (ISO 4217, кроме KZT), `rateDate`, `rateToKzt` (строкой, до 6 знаков после точки). На валюту и дату — один курс (409 `EXCHANGE_RATE_EXISTS`), исправить можно только значение |
| `enums` | GET | Русские подписи значений: `{ employeeCategory: [{ code, labelRu }] }` |

Списки этих справочников, кроме уровней сложности и `enums`, — страницами: `page` (с 1), `limit` (до 100, по умолчанию 20). Ответ — `{ items, meta: { total, page, limit } }`. У простых справочников и направлений есть ещё `q` (название или код) и `status`.

### Услуги `/catalog/services`
GET list, GET `:id`, POST, PATCH `:id`, POST `:id/archive`, POST `:id/restore`

Поля записи:
- `name`, `description?`, `type` (`MONTHLY`\|`ONE_TIME`), `unitPrice`≥0, `billingUnit`, `workScope?`
- `responsibleEmployeeId?` — исполнитель из справочника сотрудников
- `validFrom?`, `validTo?` — срок действия (даты `YYYY-MM-DD`)
- `code?` — служебный код (read, seed)

В ответе также: `responsibleEmployee { id, fullName, category, position }`, `isActive`.

### Пакеты `/catalog/packages`
| Method | Path | Описание |
|--------|------|----------|
| GET | `/catalog/packages` | Список |
| GET | `/catalog/packages/:id` | Карточка + items + estimatedItemsTotal |
| GET | `/catalog/packages/:id/estimated-total` | Ориентировочная сумма отдельно |
| POST | `/catalog/packages` | Создать с составом |
| PATCH | `/catalog/packages/:id` | Обновить (items опционально целиком) |
| POST | `/catalog/packages/:id/items` | Добавить позицию |
| PATCH | `/catalog/packages/:id/items/:itemId` | Изменить позицию |
| DELETE | `/catalog/packages/:id/items/:itemId` | Исключить позицию |
| POST | `.../archive` / `.../restore` | Архив |

Поля пакета: `name`, `description?`, `price`, `items[]`, `responsibleEmployeeId?`, `validFrom?`, `validTo?`.  
`price` — цена продажи. `estimatedItemsTotal` — справочная сумма позиций, не заменяет `price`.  
Ручная позиция не создаёт услугу в каталоге.

### Сотрудники `/employees`
GET/POST/PATCH + archive/restore; `GET /specializations`  
Поля: `fullName`, `category`, `specializations[]`, `baseRate`, `rateUnit`,  
`position?`, `email?`, `phone?`, `notes?`, `managerUserId?` (CRM-пользователь).  
В ответе `managerUser { id, fullName }` — только имя. Аккаунт User **не** создаётся.

---

## Снимки цен (для проектов)

Таблицы `project_services`, `project_packages`, `project_assignments.rate_snapshot` хранят зафиксированные значения.  
Проверка: `npm run test:e2e` (тест `price-snapshots`).

---

## Каркас следующих этапов

`/clients`, `/projects`, `/reporting/*`, `/finance/*`, `/documents` — stubs без бизнес-CRUD.
