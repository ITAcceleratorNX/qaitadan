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
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | Критерии ТЗ → статус |
| [docs/erd.md](docs/erd.md) | ERD |
| [docs/api.md](docs/api.md) | API |
| [docs/http/](docs/http/) | Коллекции запросов |

## Модули

| Модуль | Статус |
|--------|--------|
| Health, Auth, Users, Meta | готово |
| Catalog (services/packages/items) | готово |
| Employees + specializations | готово |
| Clients/Projects/Reporting/Finance/Documents | каркас (stubs) |
