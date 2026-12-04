#!/usr/bin/env bash
# Собирает образы и запускает весь стек: http://localhost:8080
#   infra/local/up.sh                      запустить или обновить
#   infra/local/compose.sh down            остановить, данные сохранятся
#   infra/local/compose.sh down --volumes  остановить и удалить данные
set -euo pipefail

local_dir="$(cd "$(dirname "$0")" && pwd)"
env_dir="$local_dir/env"

# Секреты создаются один раз на этой машине, в репозиторий они не попадают
if [ ! -f "$env_dir/stack.env" ]; then
  umask 077
  mkdir -p "$env_dir"
  secret() { openssl rand -hex 16; }
  role_password="$(secret)"
  database() { echo "DATABASE_URL=postgresql://$1:$role_password@postgres:5432/qaitadan?schema=public"; }

  cat > "$env_dir/postgres.env" <<ENV
POSTGRES_DB=qaitadan
POSTGRES_PASSWORD=$(secret)
ROLE_PASSWORD=$role_password
ENV
  # test — как production, но без HTTPS и с демо-данными
  cat > "$env_dir/app.env" <<ENV
NODE_ENV=test
$(database app_runtime)
JWT_SECRET=$(secret)$(secret)
APP_ORIGIN=http://localhost:8080
TRUST_PROXY=1
ENV
  database app_migrator > "$env_dir/migrator.env"
  # Бэкапы запускает только infra/test/backup.test.sh, хранилище и ключ создаёт он
  touch "$env_dir/backup.env"
  cat > "$env_dir/seed.env" <<ENV
ADMIN_PASSWORD=$(secret)
DEMO_PASSWORD=$(secret)
ENV
  # Этот файл последний: если скрипт прервётся, в следующий раз он начнёт заново
  cat > "$env_dir/stack.env" <<ENV
COMPOSE_PROJECT_NAME=qaitadan-local
ENV_DIR=$env_dir
SITE_ADDRESS=:8080
BACKEND_IMAGE=qaitadan-backend:local
MIGRATOR_IMAGE=qaitadan-migrator:local
BACKUP_IMAGE=qaitadan-backup:local
WEB_IMAGE=qaitadan-web:local
ENV
fi

# backend-b использует тот же образ, что backend-a. Два параллельных экспорта
# одного тега могут конфликтовать в BuildKit, поэтому каждый образ собираем один раз.
"$local_dir/compose.sh" --profile tasks build backend-a migrator backup seed web
"$local_dir/compose.sh" up --detach --wait

echo
echo "Открыть:  http://localhost:8080"
echo "Вход:     admin@, ops@, sales@, lead@, ceo@ и другие @qaitadan.local (docs/CRM_GUIDE.md, раздел 2.2)"
echo "Пароли:   $env_dir/seed.env"
