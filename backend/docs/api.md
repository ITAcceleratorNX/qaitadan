# Qaitadan CRM — API

Base URL: `http://localhost:3000/api/v1` (путей без версии нет)  
Swagger: `http://localhost:3000/api/docs` (только `/api/v1`; в production выключен, включается `SWAGGER_ENABLED=true`)  
Все маршруты с правами и все коды ошибок: [api-routes.md](api-routes.md) — создаётся из кода, тест сверяет его с кодом  
Документ OpenAPI: `backend/openapi.json` (CI сравнивает его с базовой веткой через oasdiff и выкладывает артефактом)  
HTTP-коллекции: `docs/http/auth.http`, `docs/http/directories.http`; остальные маршруты удобнее пробовать в Swagger  
Термины: [glossary.md](glossary.md). Приёмка: [ACCEPTANCE.md](ACCEPTANCE.md)

## Формат

Успех: `{ "success": true, "data": ... }`  
Ошибка: `{ "success": false, "error": { "code", "message", "details?", "requestId" } }`  
Коды ошибок — каталог `src/platform/errors/error-catalog.ts`: `VALIDATION_FAILED` (400, `details` — список нарушений), `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `UNIQUE_VIOLATION`/`REFERENCE_VIOLATION`/`EXCLUSION_VIOLATION` (409), `CHECK_VIOLATION`/`BUSINESS_RULE_VIOLATION` (422), `PAYLOAD_TOO_LARGE` (413), `INTERNAL_ERROR` (500, без подробностей — ищите по `requestId` в логах).  
Каждый ответ содержит `X-Request-Id`.  
Auth: `Authorization: Bearer <token>`

---

## Health / Auth / Users / Meta

Каждый маршрут требует одно разрешение; без правила маршрут закрыт (403). Разрешения ролей: каталог доступа `src/access/policy/access-catalog.ts`, права системных ролей — `system-roles.ts`, остальных — таблица `role_grants` (ADR-26).

| Method | Path | Доступ | Описание |
|--------|------|--------|----------|
| GET | `/health/live` | — | Процесс отвечает |
| GET | `/health/ready` | — | БД доступна, миграции применены, экземпляр не останавливается; иначе 503 |
| POST | `/auth/login` | — | Вход: `{ accessToken, expiresInSeconds, user }` и refresh-cookie. 429 `TOO_MANY_ATTEMPTS` с `Retry-After` после 5 попыток |
| POST | `/auth/refresh` | cookie + `Origin` | Новый access-токен и новая cookie. Повтор старого токена отзывает сессию |
| POST | `/auth/logout` | JWT | Завершить текущую сессию (204), действует сразу |
| POST | `/auth/logout-all` | JWT | Завершить все сессии пользователя (204) |
| POST | `/auth/change-password` | JWT | `{ currentPassword, newPassword }`. Завершает остальные сессии и открывает новую. 422: `CURRENT_PASSWORD_INVALID`, `PASSWORD_LENGTH_INVALID`, `PASSWORD_TOO_WEAK`, `PASSWORD_REUSED` |
| GET | `/auth/me` | JWT | Текущий пользователь: `roles[]` (`{ roleId, name, directionIds }`: где роль действует на самом деле, `null` — во всех направлениях), `employeeId`, `grants[]` (`{ permission, scope, directionIds }`, одно право может быть в нескольких областях; `directionIds: null` — во всех направлениях), `mustChangePassword`. Пока он `true`, `grants` пуст, а маршруты с разрешениями отвечают 403 `PASSWORD_CHANGE_REQUIRED` |
| POST/GET | `/users`, `/users/:id` | `users.manage` | Пользователи с уровнем `level` (см. ниже); `GET /users?roleId=` — держатели роли, включая отключённых; при создании — `email`, `fullName`, `roles[]` (как в `PUT /users/:id/roles`), ответ `{ user, oneTimePassword }`: пароль создаёт система, показывает один раз, он действует 72 часа |
| PUT | `/users/:id/roles` | `users.manage` | Заменить весь набор ролей вместе с направлениями: `{ "roles": [{ "roleId": "<id из GET /roles>", "directionIds": ["<uuid>"] }] }`, ответ `{ user, oneTimePassword }`. Если уровень учётной записи повышается, пароль и сессии сбрасываются, иначе `oneTimePassword` — `null`. Свои роли менять нельзя (422 `OWN_ROLES_CHANGE_FORBIDDEN`) |
| POST | `/users/:id/reset-password` | `users.manage` | Новый одноразовый пароль, все сессии завершаются. Не для себя (422 `OWN_ACCOUNT_CHANGE_FORBIDDEN`) |
| POST | `/users/:id/deactivate`, `/users/:id/activate` | `users.manage` | Отключить (доступ пропадает сразу) или включить. Не для себя |
| GET | `/users/assignees` | `employees.write` | Активные CRM-пользователи для назначения менеджера, роли — `{ id, name }` |
| GET | `/access-catalog` | `roles.read` | Каталог доступа: разделы, ресурсы, уровни, области, чувствительность |
| GET | `/roles`, `/roles/:id` | `roles.read` | Роли с уровнем, режимом направлений, числом держателей и архивом; роль целиком — с правами и разрешениями, которые она даёт. Из этого списка выбирают роли в форме пользователя |
| POST | `/roles`, `/roles/preview`, `/roles/:id/preview` | `roles.manage` | Создать роль с основанием `reason`; предпросмотр — уровень, держатели, изменения прав и список запретов `problems` |
| PATCH | `/roles/:id` | `roles.manage` | Изменить: `version` и `reason` обязательны. Системную роль не изменить (`ROLE_SYSTEM_READONLY`), уровень роли с держателями не повысить (`ROLE_LEVEL_RAISE_HAS_HOLDERS`) |
| POST | `/roles/:id/archive`, `/roles/:id/restore` | `roles.manage` | Архив и восстановление с основанием. Роли не удаляются |

**Уровни учётных записей** (`src/access/policy/account-level.ts`). Уровень роли вычисляется по её правам (`level` в `GET /roles`), у учётной записи действует самый строгий уровень из старых и новых ролей:

| `level` | Роли | Кто управляет | Отказ |
|---|---|---|---|
| `STANDARD` | Без чувствительных прав; по умолчанию тимлид, опер. маркетолог, исполнитель; или нет ролей | `users.manage.standard` (администратор) | 403 `STANDARD_ACCOUNT_FORBIDDEN` |
| `MANAGEMENT` | Есть чувствительное право не только о себе (деньги, маржа, ставки, личные данные, изменения справочников); по умолчанию РОП, финансист, бухгалтер | `users.manage.management` (CEO, опер. директор) | 403 `MANAGEMENT_ACCOUNT_FORBIDDEN` |
| `SERVER` | Системные: администратор, CEO, опер. директор | только команды `create-user` и `manage-user` на сервере | 403 `SERVER_ACCOUNT_FORBIDDEN` |

Роль в архиве (`isActive: false`; по умолчанию МОП и Юрист) выдать нельзя — 422 `ROLE_ARCHIVED`. У кого она есть, у того остаётся вместе с правами, пока её не снимут.

**Направления роли** (`directionMode` в `GET /roles`): `ALL` — во всех направлениях, `FIXED` — в направлениях самой роли, `ON_ASSIGNMENT` — в выбранных при выдаче (по умолчанию РОП, тимлид, опер. маркетолог, исполнитель). Роли `ON_ASSIGNMENT` нужно хотя бы одно направление (иначе 422 `ROLE_DIRECTIONS_REQUIRED`), остальным их не указывают (422 `ROLE_DIRECTIONS_NOT_ALLOWED`). Выдать можно только действующее направление (422 `DIRECTION_NOT_AVAILABLE`). Если роль уже выдана с направлением, а его потом отправили в архив, оно у неё останется. Области `PARTICIPANT` и `SELF` от направлений не зависят.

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
| GET | `/access-log` | `access_log.read` | Журнал доступов без финансовых значений: вход и выход, пароли, роли с направлениями, отключение, связь с карточкой сотрудника, а также изменения самих ролей (создание, права, направления, архив) с основанием. Фильтр `userId` — только события этой учётной записи; `user` — чья учётная запись, `role` — какая роль изменилась (у события роли `user` = `null`) |
| GET | `/audit` | `audit.read` | История одной записи со всеми значениями, `entityType` и `entityId` обязательны, например `Employee`. Условия оплаты — отдельные записи: `PaymentTerm` |

Данные обезличенного сотрудника в журнале заменены на `[ERASED]`, сами события остаются.

---

## Клиенты, контакты, сделки и КП (PR-3)

Списки — `{ items, meta: { total, page, limit } }`, `page` с 1, `limit` до 100. Все изменения карточек и действия с существующей сделкой/КП требуют `version` из последнего ответа, кроме создания очередной версии КП и обезличивания. Создание или изменение КП увеличивает также версию сделки: перед последующим действием перечитайте сделку. Суммы, количество, объём и курс — строки. API-описание каждого ответа и ошибок доступно в OpenAPI.

| Метод | Путь | Право | Поведение |
|---|---|---|---|
| GET | `/clients`, `/clients/:id` | `client.minimal.read` | Минимум — `id`, `name`; `client.requisites.read` добавляет `type`, `legalName`, `binIin`, `requisites`; `client.read` — заметки, архив и версию. `q` ищет только по названию. Без `status` показываются все видимые, `active/archived` отбирает только полные карточки; `all` не фильтрует архив |
| POST/PATCH | `/clients`, `/clients/:id` | `client.write` | РОП: создание и правка своего клиента. `type`: `LEGAL_ENTITY/SOLE_PROPRIETOR/INDIVIDUAL`. `binIin` — 12 цифр с контрольной суммой, БИН юрлица уникален. `requisites`: `address`, `bankName`, `iban`, `bic`; `null` очищает объект. `isActive` архивирует/восстанавливает |
| GET/POST | `/clients/:clientId/contacts` | `client.read` / `client.write` | Страница контактов / создание. `fullName`, `position?`, `phone?`, `email?`, `isPrimary?`, `consent?: { givenOn, basis, documentRef? }`; основание — `CONTRACT/WRITTEN/OTHER`. Основной действующий контакт только один |
| PATCH | `/client-contacts/:id` | `client.write` | Правка, архив через `isActive: false`; архив снимает `isPrimary` |
| POST | `/client-contacts/:id/anonymize` | `personal_data.erase` | `{ reason }`: только архивный контакт, необратимо. Персональные поля и их прежние значения в аудите стираются; сделки, суммы и история остаются |
| GET | `/deals`, `/deals/:id` | `deal.amount.read` | Финансист/бухгалтер: `id`, `number`, `amount`, `currency: KZT`. `deal.read` добавляет карточку. Порядок — номер по убыванию. Фильтры `q`, `stage`, `status`, `clientId`, `responsibleUserId`, `directionId` действуют только на полных видимых карточках |
| POST/PATCH | `/deals`, `/deals/:id` | `deal.write` | РОП создаёт свою сделку и ведёт её на 1.1–1.7. `title`, `clientId`, `contactId?`, `directionId?`, предварительная сумма `amount?` в KZT, `expectedCloseOn?`. При согласованном КП сумму меняет только согласование новой версии |
| GET | `/deals/:id/history` | `deal.read` | Новые события первыми, `after` — строковый курсор, до 50 событий; `{ items, nextCursor }` |
| POST | `/deals/:id/stage` | `deal.write` | `{ version, stage, comment? }`: следующий этап до 1.8. Направление обязательно с 1.4; для 1.8 нужно согласованное `FINAL` КП. На 1.9 переводит подписание договора |
| POST | `/deals/:id/lose` | `deal.write` | `{ version, reasonId, comment }`: отказ только на 1.1–1.7. Этап отказа остаётся в карточке |
| POST | `/deals/:id/return` | `deal.write` | `{ version, comment }`: РОП возвращает свою сделку с 1.8 на 1.7 по допущению §19.2 №12. В той же транзакции закрываются все неподписанные договоры; предподбор также снимается в этой транзакции (PR-5) |
| PUT | `/deals/:id/responsible` | `deal.reassign` | CEO/опер. директор: `{ version, responsibleUserId }`. Новый ответственный — действующий РОП с направлением сделки. Прежний теряет доступ со следующего запроса |
| GET/POST | `/deals/:dealId/proposals` | `deal.read` / `deal.write` | Страница версий / новый черновик с очередным `versionNo` |
| GET/PUT | `/proposals/:id` | `deal.read` / `deal.write` | Чтение / полная замена черновика: поля создания плюс `version` |
| POST | `/proposals/:id/send`, `/approve`, `/reject` | `deal.write` | `{ version }`: фиксация отправленного КП, согласование с клиентом, отказ по отправленному КП. Согласование меняет `deals.approvedProposalId` и сумму в KZT, прежнее согласованное КП становится `SUPERSEDED` |

`newLeads=true` выбирает только сделки без направления. С `directionId` приходят сделки выбранного направления и «Новые заявки». РОП видит только свои, руководство — все. Клиент доступен РОП через его сделки; до первой сделки — создавшему карточку. Финансист + РОП получает полную свою карточку, а чужую — только в финансовом наборе. Клиентам по назначению в проекте область открыта с PR-5: учитываются действующее участие и направления роли.

Создание КП: `{ kind: CALCULATION|INDIVIDUAL|FINAL, currency, fxRateDate?, discountAmount?, validUntil?, items }`. Для валюты, отличной от KZT, курс берётся из справочника строго за `fxRateDate`, для KZT дата курса не указывается. Позиция: `{ source: SERVICE|PACKAGE|MANUAL, serviceId?, packageId?, name, billingType: MONTHLY|ONE_TIME, workUnitId?, volume?, quantity, unitPrice }`. Источник и ссылки согласованы, для объёма нужна единица работ. Значения строки — снимок, итог считает сервер. В ответе есть `totalAmount`, `amountKzt`, `fxRate` и `fxRateDate`. После отправки содержимое неизменяемо; для исправления создают новую версию. Поведение снимка курса при правке черновика описано в [ADR-21](adr/0021-sales-snapshots-and-access.md).

Коды ошибок: `CLIENT_IDENTIFIER_INVALID`, `CLIENT_IDENTIFIER_EXISTS`, `CONTACT_NOT_AVAILABLE`, `CONTACT_PRIMARY_EXISTS`, `CONTACT_ACTIVE`, `CONTACT_ANONYMIZED`, `DEAL_DIRECTION_REQUIRED`, `DEAL_RESPONSIBLE_INVALID`, `DEAL_STAGE_INVALID`, `DEAL_CLOSED`, `DEAL_LOSS_NOT_ALLOWED`, `FINAL_PROPOSAL_REQUIRED`, `DEAL_AMOUNT_FROM_PROPOSAL`, `PROPOSAL_LOCKED`, `PROPOSAL_STATE_INVALID`, `PROPOSAL_DISCOUNT_INVALID`, `PROPOSAL_ITEM_INVALID`, `PROPOSAL_AMOUNT_TOO_LARGE`, `EXCHANGE_RATE_REQUIRED`, `CATALOG_DIRECTION_MISMATCH`. Скрытая запись и отсутствующая — одинаковый 404; устаревшая версия видимой записи — 409.

Проверка контрольного разряда ИИН — алгоритм двух циклов из [правил МВД РК №521](https://adilet.zan.kz/rus/docs/V2300032942); структура БИН — [правила №423](https://adilet.zan.kz/rus/docs/V2300032918). Проверка защищает от ошибки ввода, принадлежность номера организациям CRM не подтверждает.

---

## Договоры, приложения и файлы (PR-4)

Все пути имеют префикс `/api/v1`. Списки — страницы `{ items, meta }`, по умолчанию 20, максимум 100 записей. Ответы и коды ошибок описаны в OpenAPI.

| Метод | Путь | Право | Поведение |
|---|---|---|---|
| GET | `/contracts`, `/contracts/:id` | `contract.scope.read` | Номер, вид, статус, направление, связь с родительским договором, согласованная версия с периодом и объёмами. `contract.read` добавляет клиента, сделку, название, цены, валюту/курс и подписание |
| GET | `/deals/:id/contracts` | `contract.read` | Доступные договоры и приложения сделки, в том числе для финансиста и бухгалтера без доступа к КП |
| POST | `/contracts` | `contract.write` | `{ dealId, kind?: CONTRACT\|APPENDIX, parentContractId?, sourceProposalId?, title? }`. Ответ `{ contract, initialVersion }`; договор — на 1.8 из согласованного `FINAL` КП; приложение — после подписания основного договора этой сделки |
| PATCH | `/contracts/:id` | `contract.write` | `{ version, title }`: название до подписания; `null` очищает его |
| PUT | `/contracts/:id/number` | `contract.number.write` | Бухгалтер: `{ version, number }`, только до подписания; уникальный номер до 100 символов |
| GET | `/contracts/:id/versions`, `/contract-versions/:id` | `contract.scope.read` | История / отдельная версия с доступными наборами полей |
| POST | `/contracts/:id/versions` | `contract.write` | `{ version }` — версия **карточки договора**. Новый черновик копирует последнюю версию после её согласования или отклонения |
| PUT | `/contract-versions/:id` | `contract.write` | Полная замена содержимого черновика, включая позиции; требует версию **черновика**. Исходное КП остаётся прежним |
| POST | `/contract-versions/:id/submit` | `contract.write` | `{ version }`: зафиксировать содержимое и передать на согласование |
| POST | `/contract-versions/:id/approvals` | `contract.approve` | CEO или опер. директор: `{ version, decision: APPROVED\|REJECTED, comment? }`. Для отклонения нужна причина; ответ — обновлённая версия |
| GET | `/contract-versions/:id/approvals` | `contract.read` | Неизменяемые решения: кто, когда, в какой роли, комментарий |
| POST | `/contracts/:id/sign` | `contract.sign` | Бухгалтер: `{ version, signedOn, signedDocumentUrl }`, бизнес-дата `YYYY-MM-DD`, HTTPS-ссылка на скан. Только последняя согласованная версия; основной договор атомарно переводит сделку в `WON / CONTRACT_SIGNED` |
| GET | `/documents` | `contract.read` | Страница метаданных файлов по видимым сделкам/договорам/версиям. Запись с несколькими контекстами доступна только при доступе ко всем указанным контекстам. Загрузка файлов и выдача ссылок на скачивание — отдельный этап |

Фильтры `/contracts`: `q`, `dealId`, `clientId`, `directionId`, `status`, `kind`. Порядок — номер, затем id. Поиск по номеру доступен всем читателям; название и фильтр по клиенту — только в области `contract.read`. CEO/опер. директор создаёт, адаптирует и согласует; бухгалтер исправляет номер и подписывает; финансист читает; РОП читает свои договоры в направлениях своей роли. Смешение ролей не раскрывает цены чужой карточки. Область назначенных проектов (`ASSIGNED`) реализована в PR-5. Файлы только с клиентом пока не выдаются; дополнительные связи с клиентом и проектом проверяются независимо.

Замена версии: `{ version, currency, fxRateDate?, discountAmount?, startsOn?, endsOn?, periodLength?, periodUnit?, externalUrl?, items }`. `periodLength` — целое 1–10000 вместе с `periodUnit: MONTH|DAY`, либо оба `null`; даты и ссылка допускают `null`. До 100 позиций того же формата, что в КП; деньги, количество и объём — строки. Для валюты ≠ KZT нужен курс на указанную дату. Если валюта и дата прежние, сохранится старый снимок курса. Итог `amount` равен сумме строк минус `discountAmount`, `amountKzt` использует курс снимка. Курс исходного согласованного КП копируется без обращения к текущему справочнику.

Номер: `<префикс направления>-<год в Asia/Almaty>-<NNNN>`, приложение — `<номер договора>/<N>`. Номер, уже занятый вручную, пропускается генератором. Новая версия блокирует подписание старой до своего согласования. После подписания заголовок и условия неизменяемы, последующие изменения — новым приложением. Обновление документа увеличивает также версии договора и сделки: перед следующим действием перечитайте родительские карточки. Правила и границы транзакций — [ADR-22](adr/0022-contract-snapshots-and-orchestration.md).

Допущение §19.2 №13: подписывать без согласования нельзя; номер до подписания исправляет бухгалтер. Закрытие неподписанных договоров при `POST /deals/:id/return` и история этапа сохраняются в одной транзакции. Предподбор команды и создание проекта после подписания реализованы в PR-5.

Коды ошибок: `CONTRACT_STATE_INVALID`, `CONTRACT_DEAL_STAGE_INVALID`, `CONTRACT_PARENT_INVALID`, `CONTRACT_VERSION_LOCKED`, `CONTRACT_VERSION_STATE_INVALID`, `CONTRACT_APPROVAL_REQUIRED`, `CONTRACT_REJECTION_REASON_REQUIRED`, `CONTRACT_NUMBER_EXISTS`, `CONTRACT_NUMBER_TOO_LONG`, `CONTRACT_PERIOD_INVALID`, `CONTRACT_ITEM_INVALID`, `CONTRACT_ITEMS_REQUIRED`, `CONTRACT_DISCOUNT_INVALID`, `CONTRACT_AMOUNT_TOO_LARGE`, `CONTRACT_SIGNED`, `EXCHANGE_RATE_REQUIRED`. Конфликт версии — 409, скрытая запись — 404.

---

## Проекты, команда, периоды и пролонгация (PR-5)

Префикс `/api/v1`, страницы `{ items, meta }`, `page` с 1, `limit` до 100. Суммы и объёмы — строки, бизнес-даты — `YYYY-MM-DD`. Изменения увеличивают также версии родителей: перед следующей правкой перечитайте доступную карточку проекта. Операции с предподбором меняют версию сделки.

| Метод | Путь | Право | Поведение |
|---|---|---|---|
| GET | `/projects`, `/projects/:id` | `project.link.read` | Финансист/бухгалтер: `id`, `contractId`. `project.read` добавляет карточку, клиента и последний период. Тимлиду переданного проекта доступен краткий набор: название, клиент, период и объёмы |
| POST | `/deals/:id/project` | `project.create` | Только опер. директор. `{ name?, description?, responsibleUserId?, complexityLevelId?, startsOn?, endsOn? }`. Создание из подписанной сделки, период и объёмы из договора, конвертация предподбора; повтор — 409 |
| PATCH | `/projects/:id` | `project.write` | Опер. директор: `{ version, name?, description?, responsibleUserId?, complexityLevelId? }`. Направление, клиент и исходная сделка неизменяемы; `null` очищает nullable-поля |
| POST | `/projects/:id/status` | `project.write` | `{ version, status }`: `LAUNCH`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `TERMINATED`; завершённый проект не возобновляется |
| POST | `/projects/:id/handover` | `project.handover` | Опер. директор: `{ version }`, передача на распределение в направлении с `TEAM_LEADS` |
| GET | `/projects/:id/periods`, `/project-periods/:id` | `project.scope.read` | Периоды с доступными позициями. Даты включительны; статус определяется относительно бизнес-даты. Пролонгация и финансовые поля добавляются по отдельным правам |
| PATCH | `/project-periods/:id` | `project.period.write` | Действующий ответственный: `{ version, startsOn, endsOn }`, версия периода. До решения по продлению; Backend пересчитывает срок пролонгации и рамки проекта, записывает аудит |
| POST | `/project-periods/:id/prolongation` | `prolongation.write` | Назначенный владелец роли направления: `{ version, result, refusalReasonId?, comment?, startsOn?, endsOn?, contractVersionId? }`. `EXTENDED` создаёт следующий период; `NOT_EXTENDED` требует причину; `NOT_APPLICABLE` фиксирует отсутствие продления. Ответ `{ period, nextPeriod }` |
| GET | `/projects/:id/scope-items` | `project.scope.read` | План и факт, фильтр `periodId`. Исполнитель видит только свои распределённые позиции, свой `plannedVolume` и факт своих приёмок; цен нет. `completedVolume` — строка SUM принятых объёмов; полная область проекта получает общий факт |
| PUT | `/projects/:id/scope-assignments` | `project.scope.assign` | Опер. директор: `{ version, scopeItemId, assignmentId, plannedVolume? }`, версия проекта. Позиция и назначение — этого проекта; объём проверяется по пересечению сроков |
| PUT | `/projects/:id/target-scope-assignments` | `project.target.assign` | Тимлид распределяет объём только своему таргетологу в переданном проекте |
| GET | `/projects/:id/assignments` | `team.read` | Страница состава и истории без ставок. Тимлид видит свою постоянную команду, маркетолог и исполнитель — состав назначенного проекта |
| POST | `/projects/:id/assignments` | `project.team.write` | Опер. директор: `{ version, employeeId, projectRoleId, validFrom?, validTo? }`, версия проекта |
| POST | `/projects/:id/target-assignments` | `project.target.assign` | Тимлид: тот же запрос, только свой таргетолог. При первом распределении добавляется назначение самого тимлида; если ответственный отсутствовал, им становится тимлид |
| POST | `/project-assignments/:id/replace`, `/project-assignments/:id/replace-target` | `project.team.write` / `project.target.assign` | Версия прежнего назначения, поля нового участника и срока. Прежняя строка закрывается как `REPLACED`, новая возвращается в ответе; история сохраняется |
| POST | `/project-assignments/:id/end`, `/project-assignments/:id/end-target` | `project.team.write` / `project.target.assign` | `{ version, endsOn?, reason?: REMOVED/COMPLETED }`; по умолчанию сегодня и `REMOVED`. Тимлид снимает только своего таргетолога |
| GET | `/deals/:id/assignments` | `preliminary_team.read` | Предподбор и его история, только руководство |
| POST | `/deals/:id/assignments` | `preliminary_team.write` | Опер. директор: поля назначения + `version` сделки; только открытая сделка на 1.8 |
| POST | `/preliminary-assignments/:id/replace`, `/preliminary-assignments/:id/end` | `preliminary_team.write` | Замена / снятие предподбора по версии назначения |

Фильтры `/projects`: `q`, `directionId`, `status`; порядок по id. Поиск и фильтры карточки используют область полного или краткого чтения, поэтому финансист не может искать по скрытому названию или статусу. CEO читает все проекты и цены, но не получает права создания, управления составом и статусом. Администратор проектов не видит. РОП видит свою сделку и договор, но не проект.

Назначение действует на `[validFrom, validTo)`: дата окончания **исключается**. Пустой интервал допускается только при закрытии истории в день создания. Замена в тот же день сразу закрывает прежний доступ и не даёт пересечения. Выбрать можно действующего сотрудника нужного направления и специализации. Для роли тимлида или опер. маркетолога нужна действующая учётная запись с соответствующей ролью и направлением. Внешнему исполнителю аккаунт не требуется.

Периоды проекта, в отличие от назначений, включают обе границы. Следующий период по умолчанию начинается на следующий день после прежнего; длительность берётся из договора, а при её отсутствии копируется длительность прежнего периода. При продлении копируются снимки цен, объёмов и распределение по назначениям, действующим в новом периоде. Новая подписанная версия договора/приложения той же сделки выбирается через `contractVersionId`. Предыдущие условия остаются неизменными. Цены позиций хранятся в валюте версии договора; итог и скидка — в самой зафиксированной версии.

Действующее назначение открывает клиентскую карточку, объёмы договора и контакты команды в пределах своей роли и направления. Снятие, истечение срока, архив/отвязка карточки и смена направлений действуют со следующего запроса, даже с прежним токеном. Исполнителю в договоре доступны только его объёмы, а маркетологу и тимлиду — объёмы проекта. Файлы со связью с проектом требуют также права на этот проект; одна видимая связь не открывает другую скрытую.

`POST /deals/:id/return` в одной транзакции снимает предподбор, закрывает неподписанные договоры и возвращает сделку с 1.8 на 1.7. Допущение §19.2 №16: даты правит действующий ответственный, статус — опер. директор. PR-6 добавляет события, чтение прошлых задач и факт приёмки; автоматическая постановка задач остаётся отдельным ТЗ. При продлении копируется план, факт нового периода равен нулю. В краткой карточке переданного тимлиду проекта `completedVolume` отсутствует. Подробности — [ADR-23](adr/0023-project-periods-and-membership.md), [ADR-24](adr/0024-work-acceptance-and-context.md).

Основные ошибки: `PROJECT_ALREADY_EXISTS_FOR_DEAL`, `PROJECT_SIGNED_CONTRACT_REQUIRED`, `PROJECT_DIRECTION_MISMATCH`, `PROJECT_PERIOD_REQUIRED`, `PROJECT_PERIOD_INVALID`, `PROJECT_PERIOD_OVERLAP`, `PROJECT_PERIOD_DECIDED`, `PROJECT_CLOSED`, `PROJECT_STATUS_INVALID`, `PROJECT_RESPONSIBLE_INVALID`, `PROJECT_DISTRIBUTION_FORBIDDEN`, `ASSIGNMENT_EMPLOYEE_INVALID`, `ASSIGNMENT_PERIOD_INVALID`, `ASSIGNMENT_OVERLAP`, `ASSIGNMENT_CLOSED`, `PROJECT_SCOPE_INVALID`, `PROJECT_SCOPE_VOLUME_INVALID`, `PROLONGATION_REASON_REQUIRED`, `PROLONGATION_OWNER_REQUIRED`. Скрытая запись — 404, конфликт версии — 409.

---

## Снимки цен (для проектов)

Таблицы `contract_items` и `project_scope_items` хранят собственные снимки цен и объёмов. Условия оплаты сотрудников хранятся в истории `payment_terms`; ставка больше не дублируется в назначении.
Проверка: `npm run test:e2e` (тест `price-snapshots`).

---

## Каркас следующих этапов

`GET /reporting/periods` — только чтение отчётных месяцев. Отчёты, их подтверждение и запись финансовых процессов (создание и утверждение начислений, счета и оплаты) — следующие ТЗ.

## Задачи, календарь и каналы связи (PR-6)

Все пути ниже имеют префикс `/api/v1`. Запись состояния требует текущую `version` (409 при конфликте), кроме создания. Ответы формируются явным presenter без полей родительской карточки. [ADR-24](adr/0024-work-acceptance-and-context.md) описывает транзакции и ограничения БД.

| Метод | Путь | Право | Вход / поведение |
|---|---|---|---|
| GET | `/tasks`, `/tasks/:id` | `task.read` | Карточки и страницы видимых задач; фильтры `q`, `projectId`, `dealId`, `directionId`, `assigneeEmployeeId`, `status`, `page`, `limit` |
| GET | `/tasks/:id/history` | `task.read` | `{ items, nextCursor }`, `after` — UUID строки, `limit` до 100; порядок по `seqNo` внутри задачи |
| GET | `/tasks/:id/acceptance` | `task.read` | Неизменяемый снимок принятого объёма либо 404, если приёмки ещё нет |
| POST | `/tasks` | `task.create` | `title`, `assigneeEmployeeId`, ровно одно из `dealId`/`projectId`; необязательные `description`, `type`, `projectPeriodId`, `scopeItemId`, `dueAt`, `plannedVolume`, `workUnitId` |
| POST | `/tasks/:id/start`, `/tasks/:id/submit` | `task.execute` | `{ version }`; только действующий получатель; начало из ASSIGNED, сдача из IN_PROGRESS/REWORK |
| POST | `/tasks/:id/rework` | `task.review` | `{ version, comment }`, обязательный непустой комментарий; только постановщик, из ON_REVIEW |
| POST | `/tasks/:id/accept` | `task.review` | `{ version, acceptedVolume?, comment? }`; только постановщик, из ON_REVIEW; возвращает снимок приёмки |
| POST | `/tasks/:id/cancel` | `task.cancel` | `{ version, reason }`; постановщик отменяет IN_PROGRESS/ON_REVIEW/REWORK с непустой причиной |
| DELETE | `/tasks/:id` | `task.delete` | Тело `{ version }`; постановщик мягко удаляет только ASSIGNED, задача больше не читается через API |
| POST | `/tasks/:id/reassign-assigner` | `task.reassign` | `{ version, assignerUserId }`; только опер. директор, прежний постановщик отключён/уволен; новый имеет право постановки |
| GET | `/events`, `/events/:id` | `event.read` | Страница календаря; фильтры `q`, `projectId`, `directionId`, `status`, `from`, `to`, `page`, `limit` |
| POST | `/events` | `strategy_session.write` | `projectId`, `title`, `startsAt`, необязательные `endsAt`, `locationOrUrl`, `participants`; создаёт STRATEGY_SESSION в PLANNED |
| PATCH | `/events/:id` | `strategy_session.write` | `{ version, title?, startsAt?, endsAt?, locationOrUrl? }`; перенос времени/места сбрасывает согласование |
| POST | `/events/:id/approve`, `/events/:id/complete` | `strategy_session.write` | `{ version }`; PLANNED → CONFIRMED → COMPLETED |
| POST | `/events/:id/cancel` | `strategy_session.write` | `{ version, reason }`, непустая причина; только незавершённое событие |
| POST | `/events/:id/participants` | `strategy_session.write` | `{ version, userId? / employeeId? / contactId? }`: ровно одна ссылка; ответ — обновлённое событие |
| POST | `/events/:id/participants/:participantId/remove` | `strategy_session.write` | `{ version }`; только незавершённое событие |
| GET | `/projects/:id/communication-channels` | `project.read` | Список ссылок чатов карточки, до трёх провайдеров |
| PUT | `/projects/:id/communication-channels/:provider` | `project.write` | Сохранение канала опер. директором |
| GET | `/deals/:id/communication-channels` | `deal.read` | Ссылки чатов доступной полной карточки сделки |
| PUT | `/deals/:id/communication-channels/:provider` | `deal.write` | Сохранение канала по области редактирования сделки и её этапу |

**Области задач.** CEO/опер. директор читают все; тимлид/маркетолог — назначенные проекты; остальные бизнес-роли — лично поставленные/полученные задачи. Администратор, МОП и юрист задач не читают. Личный контекст — только `{ type, id, title }`; он действует независимо от направлений роли и не открывает родителя. Снятие с проекта сохраняет чтение прошлых задач, но закрывает исполнение. Создание по сделке разрешено CEO/опер. директору; по проекту дополнительно действуют правила специализаций ТЗ №2 Т8 и текущее участие. РОП задачи не ставит. Руководство не принимает чужую задачу вместо постановщика. Передача постановки открытой задачи сохраняет автора и исторического получателя, включая уволенного после сдачи.

**Объём и факт.** Объёмы — строки Decimal(14,3); моменты — строгий ISO 8601 с часовым поясом, в ответах UTC. `scopeItemId` требует период того же проекта, единица наследуется из снимка позиции (даже архивная). `plannedVolume` требует единицу работ. Метрическая приёмка требует положительный `acceptedVolume`; неметрическая хранит `"0"` и `workUnitId: null`. Повторная приёмка возвращает исходный результат независимо от старой версии/другого объёма. Факт суммируется по неизменяемым приёмкам; исполнитель получает только свой факт, полная область — общий. План не ограничивает факт. Продление не копирует приёмки. Типы задач: GENERAL (по умолчанию), PROLONGATION_REPORT/PROLONGATION_CALL (требуют период проекта), STRATEGY_SESSION (по настройке направления).

**Календарь.** CEO/опер. директор читают всё; тимлид/маркетолог — назначенные проекты; исполнитель — события с собственным приглашением. РОП, финансист, бухгалтер и администратор календарь не читают даже при приглашении. По допущению №16 запись доступна CEO и назначенному маркетологу только для стратсессий, предусмотренных направлением. Согласует любой один из них. Приглашение не открывает карточку проекта. Контакт должен принадлежать клиенту события. Маркетолог приглашает участников проекта и руководство; CEO может пригласить иных действующих пользователей/сотрудников. В начальном массиве до 100 участников. Завершённые/отменённые события и участники неизменяемы. Фильтр времени выбирает пересечение с `[from,to)`, включая событие, начавшееся раньше `from`; пустой/обратный диапазон — 422.

**Каналы.** Провайдер TELEGRAM/WHATSAPP/OTHER; PUT содержит `{ version, externalId?, url? }`, хотя бы один адрес обязателен, URL только HTTPS. `version: 0` создаёт запись, текущая положительная версия заменяет поля существующей. На привязку и провайдера одна строка. Доступ к личной задаче не открывает каналы. Интеграции с мессенджерами и автоматическая постановка задач здесь не запускаются.

Основные ошибки: `WORK_BINDING_INVALID`, `WORK_SOURCE_CLOSED`, `TASK_ASSIGNMENT_FORBIDDEN`, `TASK_EXECUTION_FORBIDDEN`, `TASK_REVIEW_FORBIDDEN`, `TASK_TRANSITION_INVALID`, `TASK_DELETE_FORBIDDEN`, `TASK_CLOSED`, `TASK_REASON_REQUIRED`, `TASK_VOLUME_INVALID`, `TASK_SOURCE_INVALID`, `TASK_ASSIGNER_AVAILABLE`, `TASK_ACCEPTANCE_IMMUTABLE`, `EVENT_DATES_INVALID`, `STRATEGY_SESSION_NOT_REQUIRED`, `STRATEGY_SESSION_FORBIDDEN`, `EVENT_CLOSED`, `EVENT_APPROVAL_REQUIRED`, `EVENT_PARTICIPANT_INVALID`, `CHANNEL_ADDRESS_REQUIRED`. Скрытая запись — 404, конфликт версии — 409; неизменяемость защищена также БД.

## Финансовый фундамент (PR-7)

Запись финансовых процессов остаётся отдельному ТЗ. PR-7 хранит параметры, снимки расчётов, начисления и расходы; API предоставляет чтение. Существующие команды условий оплаты сохраняют прежние права. Формулы сверены с полученным Excel; подробности — [ADR-25](adr/0025-financial-foundation-and-excel.md).

| Метод | Путь | Право | Ответ / фильтры |
|---|---|---|---|
| GET | `/finance/accruals` | `accrual.read` | Страница начислений: `employeeId`, `projectId`, `accrualMonth` (YYYY-MM-01), `kind`, `status`, `page`, `limit`. Порядок: месяц по убыванию, id |
| GET | `/finance/accruals/:id` | `accrual.read` | Одно начисление в той же области; скрытое — 404 |
| GET | `/finance/parameter-sets` | `finance.parameters.read` | Версии параметров агентства/направления: `directionId`, `status`, `page`, `limit`. Порядок: effectiveFrom по убыванию, id. Только руководство |
| GET | `/finance/invoices` | `invoice.read` | Счета: id, projectId, periodId, number, amount, currency, status, issuedAt, dueDate |
| GET | `/finance/payments` | `invoice.read` | Оплаты: id, projectId, invoiceId, periodId, amount, currency, paidAt, method |
| GET | `/finance/schedule` | `invoice.read` | График: id, projectId, amount, currency, dueDate, isPaid, paidAt |

Все пути имеют префикс `/api/v1`. Счета/оплаты/график фильтруются по `projectId`, `page`, `limit`; возвращают `{ items, meta }`. Права этих трёх списков — CEO, опер. директор, финансист и бухгалтер. Сами ссылки не открывают карточку проекта. Счета/оплаты упорядочены по дате и id, график — по dueDate и id.

Начисление содержит `id`, `employeeId`, `projectId`, `projectPeriodId`, `reportingPeriodId`, `kind`, `status`, `accrualMonth`, `amount`, `currency`, `fxRate`, `fxRateDate`, `amountKzt`, `blockerCode`, `version`, `createdAt`. Суммы и курсы — строки, бизнес-даты — YYYY-MM-DD. Виды: SALARY, PROJECT_RATE, PER_UNIT, BONUS, MANUAL, ADJUSTMENT; статусы: DRAFT, NEEDS_REVIEW, APPROVED, CANCELLED. У строки NEEDS_REVIEW нет суммы (`amount` и `amountKzt` — null), причина — `blockerCode` (ADR-29).

Руководство и финансовые роли читают все начисления, РОП и исполнитель — только свои (`SELF`), независимо от направлений их роли. Без действующей связанной карточки сотрудника личная область пуста. Тимлид/маркетолог/администратор/МОП/юрист доступа не получают. Фильтр чужого employeeId возвращает пустую страницу, total считается в видимой области. Поиска и сортировки по скрытым ставкам/основаниям нет.

`accrual.basis.read` проверяется для каждой строки отдельно и добавляет `paymentTermId`, `taskAcceptanceId`, `adjustsAccrualId`, `basis`. В `basis` только сохранённые `scheme`, `currency`, `fixedAmount`, `perProjectAmount`, `unitRate`, `workUnitId`; при отсутствии условий — null. Руководство/финансовые роли видят основание всех начислений, РОП — своих, исполнитель не получает эти поля. Это право не открывает `/employees/:id/payment-terms`, имена/контакты, комментарии, чужие ставки или родительские карточки. Изменение условий не переписывает сохранённое основание.

Параметры содержат `id`, `name`, `directionId`, `versionNo`, `version`, `status`, `effectiveFrom`, `effectiveTo`, `plannedProjectsCount`, `avgAgencyCheck`, `taxRate`. Денежные значения — KZT. Списки не раскрывают строки административных окладов. POST/PATCH этих финансовых ресурсов пока отсутствуют, автоматическая генерация/утверждение/выплата начислений не запускаются. Приёмка Work только сохраняет принятый объём; оклад, распределённый в плановый ФОТ, не становится второй проектной выплатой.

Основные ошибки БД: `FINANCE_INPUT_INVALID`, `ACCRUAL_BASIS_INVALID`, `FINANCIAL_RECORD_IMMUTABLE`, `PAYMENT_SCHEME_NOT_SUPPORTED`; конфликт ключа — `UNIQUE_VIOLATION`. Будущий сценарий обработки начислений должен возвращать существующую запись по детерминированному ключу; сейчас API записи не опубликован. `Money` запрещает сложение разных валют (`CURRENCY_MISMATCH`).
