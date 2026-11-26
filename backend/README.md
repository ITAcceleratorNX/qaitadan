# Qaitadan CRM — Backend

NestJS + Prisma + PostgreSQL.  
Этапы: фундамент (auth/роли/схема) + справочники (услуги/пакеты/сотрудники).

## Запуск

```bash
cp .env.example .env
# DATABASE_URL → ваш Postgres

npm install
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

- API: http://localhost:3000/api  
- Swagger: http://localhost:3000/api/docs  

### Seed-учётки

| Email | Пароль | Роль |
|-------|--------|------|
| admin@qaitadan.local | Admin123! | ADMIN |
| ops@qaitadan.local | OpsDirector1! | OPERATIONS_DIRECTOR |
| sales@qaitadan.local | SalesUser1! | SALES |

Docker Postgres (опционально): `docker compose up -d` и URL из `.env.example`.

## Приёмка по ТЗ

```bash
npm run verify:snapshots   # снимки цен не меняются при правке справочника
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
