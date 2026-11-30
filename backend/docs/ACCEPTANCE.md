# Приёмка Backend по ТЗ (Qaitadan CRM)

Документ закрывает критерии двух Backend-ТЗ: **Фундамент** и **Справочники**.

## A. Фундамент

| Критерий ТЗ | Статус | Где проверить |
|-------------|--------|---------------|
| Backend запускается, БД и миграции | ✅ | `README.md`, `npx prisma migrate deploy` |
| ERD соответствует миграциям | ✅ | `docs/erd.md`, `prisma/schema.prisma` |
| Login / logout / me | ✅ | `POST/GET /api/auth/*`, Swagger |
| Неверный логин → отказ; без JWT → 401 | ✅ | Swagger / `docs/http/auth.http` |
| Admin создаёт пользователя и меняет 6 ролей | ✅ | `/api/users`, `/api/meta/roles` |
| Исполнители ≠ пользователи | ✅ | `employees` без User; seed не создаёт аккаунт сотруднику |
| Назначение на проекты в модели | ✅ | `project_assignments` + `rate_snapshot` |
| Каркас модулей | ✅ | clients/projects/reporting/finance/documents stubs |
| `.env.example`, инструкция, OpenAPI | ✅ | `.env.example`, `README.md`, `/api/docs` |

## B. Справочники

| Критерий ТЗ | Статус | Где проверить |
|-------------|--------|---------------|
| CRUD услуг/пакетов/сотрудников через JWT | ✅ | `/api/catalog/*`, `/api/employees` |
| Пакет: каталог + ручные позиции | ✅ | create/update + `POST .../items` |
| Позиции независимо от услуги | ✅ | `PATCH .../items/:itemId` не меняет `services` |
| Цена пакета ≠ ориентировочная сумма | ✅ | `price` + `estimatedItemsTotal`, `GET .../estimated-total` |
| Сотрудник: спец-и, STAFF/FREELANCER, ставка+единица | ✅ | `/api/employees` |
| Архив по умолчанию скрыт, фильтр + restore | ✅ | `?status=active\|archived\|all` |
| Смена справочной цены/ставки не трогает снимки | ✅ | `npm run test:e2e` (тест `price-snapshots`) |
| Миграции + описание API + тестовые запросы | ✅ | migrations, `docs/api.md`, `docs/http/*` |

## C. Расширения справочников (поверх исходного ТЗ)

| Критерий | Статус | Где |
|----------|--------|-----|
| Ответственный сотрудник на услуге/пакете | ✅ | `responsibleEmployeeId`, UI карточек |
| Срок действия `validFrom` / `validTo` | ✅ | API + карточки |
| Менеджер CRM у исполнителя | ✅ | `managerUserId`, `GET /users/assignees` |
| Права write из `/meta/roles` на фронте | ✅ | `AuthContext` |
| Подтверждение архива + фильтр Активные/Архив | ✅ | FE вкладки |

## Роли (текущая матрица MVP)

| Роль | Users | Справочники write | Справочники read |
|------|-------|-------------------|------------------|
| ADMIN | да | да | да |
| OPERATIONS_DIRECTOR | нет | да | да |
| TEAM_LEAD / SALES / FINANCIER / ACCOUNTANT | нет | нет | да |

Полная матрица по проектам/финансам — следующие этапы (как в ТЗ).

## Учётки после seed

| Email | Пароль | Роль |
|-------|--------|------|
| admin@qaitadan.local | `ADMIN_PASSWORD` из `.env` | ADMIN |
| ops@qaitadan.local | `DEMO_PASSWORD` из `.env` | OPERATIONS_DIRECTOR |
| sales@qaitadan.local | `DEMO_PASSWORD` из `.env` | SALES |

## Команды проверки

```bash
cd backend
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
# другой терминал (нужен Docker):
npm run test:e2e
```

Swagger: http://localhost:3000/api/docs
