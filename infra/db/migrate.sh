#!/bin/sh
# Шаг миграции в образе migrator: миграции, затем права ролей (grants.sql).
# DATABASE_URL должен быть от app_migrator: таблицы принадлежат тому, кто их создал.
set -eu

prisma() {
  node /app/node_modules/prisma/build/index.js "$@"
}

# Миграции от другой роли дали бы таблицам другого владельца, и следующая выкатка
# остановилась бы с ошибкой must be owner of table
prisma db execute --schema prisma/schema.prisma --stdin <<'SQL'
DO $$
BEGIN
  IF current_user <> 'app_migrator' THEN
    RAISE EXCEPTION 'Migrations must run as app_migrator, not as %', current_user;
  END IF;
END $$;
SQL

prisma migrate deploy
prisma db execute --schema prisma/schema.prisma --file /app/infra/db/grants.sql
