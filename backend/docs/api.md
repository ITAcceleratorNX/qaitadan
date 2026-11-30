# Qaitadan CRM — API

Base URL: `http://localhost:3000/api/v1` (старый `/api/...` — устаревший алиас с заголовками `Deprecation` и `Link`)  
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

| Method | Path | Роль | Описание |
|--------|------|------|----------|
| GET | `/health/live` | — | Процесс отвечает |
| GET | `/health/ready` | — | БД доступна, миграции применены, экземпляр не останавливается; иначе 503 |
| GET | `/health` | — | Устаревший алиас `/health/ready` |
| POST | `/auth/login` | — | Вход |
| POST | `/auth/logout` | JWT | Выход |
| GET | `/auth/me` | JWT | Текущий пользователь |
| POST/GET/PATCH | `/users...` | ADMIN | Пользователи и роли |
| GET | `/users/assignees` | ADMIN \| OPS | Активные CRM-пользователи для назначения менеджера |
| GET | `/meta/roles` | JWT | 6 ролей и текущие права MVP (`manageDirectories` и др.) |

---

## Справочники

Чтение — любой JWT. Запись — `ADMIN` \| `OPERATIONS_DIRECTOR`.  
Списки: `q`, `status=active|archived|all` (default `active`).  
Сотрудники: ещё `category=STAFF|FREELANCER`.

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
Аккаунт User **не** создаётся.

---

## Снимки цен (для проектов)

Таблицы `project_services`, `project_packages`, `project_assignments.rate_snapshot` хранят зафиксированные значения.  
Проверка: `npm run test:e2e` (тест `price-snapshots`).

---

## Каркас следующих этапов

`/clients`, `/projects`, `/reporting/*`, `/finance/*`, `/documents` — stubs без бизнес-CRUD.
