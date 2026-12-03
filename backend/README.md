# Qaitadan CRM — Backend

NestJS + Prisma + PostgreSQL.  
Этапы: фундамент (auth/роли/схема) + справочники (услуги/пакеты/сотрудники).

## Запуск

```bash
cp .env.example .env
# DATABASE_URL → ваш Postgres; ADMIN_PASSWORD и DEMO_PASSWORD — пароли демо-учёток

npm install
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

- API: http://localhost:3000/api/v1  
- Swagger: http://localhost:3000/api/docs  

### Seed-учётки (только development и test)

| Email | Пароль | Роль |
|-------|--------|------|
| admin@qaitadan.local | `ADMIN_PASSWORD` из `.env` | ADMIN |
| ops@qaitadan.local | `DEMO_PASSWORD` из `.env` | OPERATIONS_DIRECTOR |
| sales@qaitadan.local | `DEMO_PASSWORD` из `.env` | SALES_HEAD |
| lead@qaitadan.local | `DEMO_PASSWORD` из `.env` | TEAM_LEAD |

Docker Postgres (опционально): `docker compose up -d` и URL из `.env.example`.

Весь стек, как на сервере, — `infra/local/up.sh` из корня ([README](../README.md#весь-стек-локально)). Выкатка и бэкапы — [`docs/runbooks/`](../docs/runbooks/).

## Приёмка по ТЗ

```bash
npm run test:e2e   # в том числе: снимки цен не меняются при правке справочника
```

Полный чеклист: [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)

## Документация

| Файл | Содержание |
|------|------------|
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | Критерии ТЗ №1 и ТЗ №2 и тесты, которые их проверяют |
| [docs/TZ01_REPORT.md](docs/TZ01_REPORT.md) | Результаты: тесты, репетиция первого запуска, открытые вопросы |
| [docs/erd.md](docs/erd.md) | ERD |
| [docs/db-constraints.md](docs/db-constraints.md) | Ограничения БД (создаётся из базы) |
| [docs/migrations.md](docs/migrations.md) | Миграции и порядок работы с ними |
| [docs/api.md](docs/api.md) | API: форматы, страницы, ошибки |
| [docs/api-routes.md](docs/api-routes.md) | Все маршруты и коды ошибок (создаётся из кода) |
| [docs/glossary.md](docs/glossary.md) | Термины агентства в коде, базе и API |
| [docs/adr/](docs/adr/) | Архитектурные решения |
| [docs/http/](docs/http/) | Запросы для IDE: вход и справочники |

## Модули

| Модуль | Статус |
|--------|--------|
| Health, Auth, Users, Meta, журнал | готово |
| Directory: справочники, каталог, сотрудники, условия оплаты | готово |
| Sales, Documents, Projects, Work | готово |
| Finance | параметры, экономика, начисления, расходы; счета и оплаты — только чтение |
| Reporting | каркас для следующего ТЗ |
