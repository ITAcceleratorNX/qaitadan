#!/usr/bin/env bash
# Репетиция первого запуска (§8.3 плана): шаги «Первый запуск» из docs/runbooks/deploy.md
# на пустой базе, без seed.
#   1. База с UTF-8 и роли из infra/db/roles.sql, у каждой роли свой пароль.
#   2. Первая выкатка deploy.sh: миграции, приложение, smoke-проверка, мониторинг.
#   3. create-user: администратор, CEO и опер. директор, основание — в журнале.
#   4. Первый вход с одноразовым паролем и первые учётные записи через API.
#   5. Бэкап и восстановление в отдельную базу, как в ежемесячной проверке.
#   6. Smoke-проверка и тестовый алерт (вместо Telegram — сервер в контейнере).
#   7. Откат: прежнего релиза нет, поэтому пустую базу пересоздают и выкатывают снова.
#
# Отдельный проект Docker со своими секретами, базой и портом: рабочий стек не меняется.
# Нужны образы qaitadan-*:local (infra/local/up.sh) и Linux, как на сервере. На Mac:
#   infra/test/in-linux.sh infra/test/first-launch.test.sh
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
project="${COMPOSE_PROJECT_NAME:-qaitadan-local}-launch"
if [[ ! "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]]; then echo 'Invalid COMPOSE_PROJECT_NAME' >&2; exit 1; fi
export COMPOSE_PROJECT_NAME="$project"
port="${LAUNCH_PORT:-8081}"
# Тот же хост, что у рабочего стека: в контейнере in-linux.sh это host.docker.internal
url="$(sed -E 's#^(https?://[^:/]+).*#\1#' <<< "${STACK_URL:-http://localhost:8080}"):$port"
root="$infra/local/env/first-launch-$project"
release="$root/releases/r1"
database="$project-database"
restore_network="$project-restore"
restore_db="$project-restore-db"
s3_name="$project-s3"
telegram_name="$project-telegram"
# Те же образы, что в остальных тестах: версии обновляются в одном месте
postgres_image="$(awk '/^ *image: postgres:/ { print $2; exit }' "$infra/compose.local.yml")"
s3_image="$(sed -n 's/^s3_image=//p' "$infra/test/backup.test.sh")"
reason='Репетиция первого запуска, согласовал тимлид'
migrations="$(find "$infra/../backend/prisma/migrations" -mindepth 1 -maxdepth 1 -type d | wc -l | xargs)"
failed=0

# Одноразовые пароли не печатаются, даже если проверка не прошла
mask() { sed -E 's/(One-time password: |"oneTimePassword":")[^"[:space:]]+/\1***/g'; }

expect() {
  if grep --quiet --extended-regexp -- "$3" <<< "$2"; then
    echo "PASS  $1"
  else
    echo "FAIL  $1: expected /$3/, got:"
    tail -n 15 <<< "$2" | mask | sed 's/^/      /'
    failed=1
  fi
}

secret() { od -An -N16 -tx1 /dev/urandom | tr -d ' \n'; }

# sql <контейнер> <база> [параметры psql…]; запрос — из stdin или -c
sql() { docker exec -i "$1" psql -U postgres -d "$2" -qtAX -v ON_ERROR_STOP=1 "${@:3}"; }

# То же, что current/compose.sh на сервере
compose() { "$release/compose.sh" "$@"; }

# Команда учётных записей так, как её запускают на сервере (deploy.md, «Первый запуск»)
cli() { compose run --rm --no-deps backend-a node "dist/cli/$1.js" "${@:2}" 2>&1; }

# Код выхода команды, её вывод не нужен
status() {
  local code=0
  "$@" > /dev/null 2>&1 || code=$?
  echo "$code"
}

# api <метод> <путь> [токен] [тело JSON] — тело ответа и последней строкой код HTTP
api() {
  local args=(--silent --max-time 15 --request "$1" --write-out '\n%{http_code}')
  if [ -n "${3:-}" ]; then args+=(--header "Authorization: Bearer $3"); fi
  if [ -n "${4:-}" ]; then args+=(--header 'Content-Type: application/json' --data "$4"); fi
  curl "${args[@]}" "$url/api/v1$2"
}

field() { head -n 1 | jq -r "$1"; }

credentials() { jq -nc --arg email "$1" --arg password "$2" '{email: $email, password: $password}'; }

# Первый вход: одноразовый пароль, затем свой. Токен новой сессии — в $token
first_sign_in() {
  local email="$1" otp="$2" response
  response="$(api POST /auth/login '' "$(credentials "$email" "$otp")")"
  expect "$email signs in with the one-time password" "$response" '"mustChangePassword":true'
  token="$(field .data.accessToken <<< "$response")"
  expect '  and can do nothing until it is changed' \
    "$(api GET /references/directions "$token")" '"code":"PASSWORD_CHANGE_REQUIRED"'
  response="$(api POST /auth/change-password "$token" "$(jq -nc --arg current "$otp" \
    --arg new "Launch-$(secret)" '{currentPassword: $current, newPassword: $new}')")"
  expect '  then sets an own password' "$response" '"mustChangePassword":false'
  token="$(field .data.accessToken <<< "$response")"
  expect '  and the one-time password stops working' \
    "$(api POST /auth/login '' "$(credentials "$email" "$otp")" | tail -n 1)" '^401$'
}

# role_id <название> — UUID действующей роли из ответа GET /roles
role_id() {
  head -n 1 | jq -er --arg name "$1" \
    'first(.data[] | select(.name == $name and .isActive and (.isSystem | not)) | .id)
      // error("Active role not found: " + $name)'
}

# new_user <токен> <email> <id роли> [id направления] — ответ POST /users
new_user() {
  api POST /users "$1" "$(jq -nc --arg email "$2" --arg roleId "$3" --arg direction "${4:-}" \
    '{email: $email, fullName: "Пользователь Репетиции",
      roles: [{roleId: $roleId} + (if $direction == "" then {} else {directionIds: [$direction]} end)]}')"
}

# Ждёт, пока запрос к Prometheus не вернёт значение; печатает последнее
wait_for_metric() {
  local value='' _
  for _ in $(seq 60); do
    value="$(compose exec -T prometheus wget -qO- --post-data "query=$1" \
      http://127.0.0.1:9090/api/v1/query | jq -r '.data.result[0].value[1] // empty')"
    if [ "$value" = "$2" ]; then break; fi
    sleep 2
  done
  echo "$value"
}

wait_for_postgres() {
  local _
  for _ in $(seq 60); do
    if docker exec "$1" pg_isready -q -U postgres -h 127.0.0.1; then return 0; fi
    sleep 1
  done
  echo "PostgreSQL in $1 did not start" >&2
  return 1
}

# Пароли ролей задаёт администратор базы; у каждой роли свой
set_passwords() {
  sql "$1" "$2" -v migrator="$migrator_password" -v runtime="$runtime_password" \
    -v backup="$backup_password" <<'SQL'
ALTER ROLE app_migrator PASSWORD :'migrator';
ALTER ROLE app_runtime PASSWORD :'runtime';
ALTER ROLE app_backup PASSWORD :'backup';
SQL
}

# Пустая база и роли (шаг 1 §8.3)
create_database() {
  sql "$database" postgres -c 'DROP DATABASE IF EXISTS qaitadan WITH (FORCE)' \
    -c 'CREATE DATABASE qaitadan'
  sql "$database" qaitadan -q < "$infra/db/roles.sql" > /dev/null
  set_passwords "$database" qaitadan
}

deploy() {
  local code=0
  "$release/deploy.sh" > "$root/deploy.log" 2>&1 || code=$?
  echo "$code"
}

# Только своё и только по именам
remove_resources() {
  # Сначала контейнеры теста: пока они в сети стека, compose её не удалит
  docker rm --force --volumes "$telegram_name" "$s3_name" "$restore_db" > /dev/null 2>&1 || true
  if [ -f "$release/compose.sh" ]; then
    compose --profile tasks --profile monitoring down --volumes --remove-orphans \
      > /dev/null 2>&1 || true
  fi
  docker rm --force --volumes "$database" > /dev/null 2>&1 || true
  docker network rm "${project}_internal" "$database" "$restore_network" > /dev/null 2>&1 || true
}

# ─── Сервер: папки, настройки, секреты (deploy.md, «Подготовка окружения») ────────

rm -rf "$root"
mkdir -p "$release" "$root/shared/env" "$root/keys"
cp "$infra"/{compose.yml,compose.sh,deploy.sh,smoke.sh} "$release/"
cp -R "$infra/monitoring" "$release/"
cat > "$release/release.env" <<ENV
BACKEND_IMAGE=qaitadan-backend:local
MIGRATOR_IMAGE=qaitadan-migrator:local
WEB_IMAGE=qaitadan-web:local
BACKUP_IMAGE=qaitadan-backup:local
ENV
remove_resources
trap 'remove_resources; rm -rf "$root"' EXIT

migrator_password="$(secret)"
runtime_password="$(secret)"
backup_password="$(secret)"
access_key="$(secret)"
secret_key="$(secret)"
db_url() { echo "postgresql://$1:$2@database:5432/qaitadan?schema=public"; }

cat > "$root/shared/site.env" <<ENV
COMPOSE_PROJECT_NAME=$project
SITE_ADDRESS=:8080
APP_ENVIRONMENT=staging
SMOKE_URL=$url
ENV
# Управляемая база — в отдельной приватной сети; порт сайта и Prometheus не заняты
cat > "$root/shared/compose.override.yml" <<YML
services:
  backend-a: { networks: [internal, database] }
  backend-b: { networks: [internal, database] }
  migrator: { networks: [internal, database] }
  backup: { networks: [internal, database] }
  web:
    ports: !override ['127.0.0.1:$port:8080']
  prometheus:
    ports: !reset []
networks:
  database:
    external: true
    name: $database
YML
(
  umask 077
  # staging, как на первой репетиции: HTTPS и сертификат проверяются уже на сервере
  cat > "$root/shared/env/app.env" <<ENV
NODE_ENV=staging
DATABASE_URL=$(db_url app_runtime "$runtime_password")
JWT_SECRET=$(secret)$(secret)
APP_ORIGIN=https://crm.launch.test
TRUST_PROXY=1
ENV
  echo "DATABASE_URL=$(db_url app_migrator "$migrator_password")" > "$root/shared/env/migrator.env"
  # Пока бэкапов нет, файл пустой (deploy.md, §3)
  touch "$root/shared/env/backup.env"
  cat > "$root/shared/env/alertmanager.env" <<ENV
TELEGRAM_BOT_TOKEN=123456:first-launch-token
TELEGRAM_CHAT_ID=-1001
TELEGRAM_API_URL=http://$telegram_name:8080
ENV
)

# ─── 1. База и роли ─────────────────────────────────────────────────────────

docker network create --internal "$database" > /dev/null
docker run --detach --name "$database" --network "$database" --network-alias database \
  --env POSTGRES_PASSWORD="$(secret)" "$postgres_image" > /dev/null
wait_for_postgres "$database"
create_database

expect 'the database uses UTF-8 and a non-C locale' \
  "$(sql "$database" postgres -c \
    "SELECT pg_encoding_to_char(encoding) || ' ' || datcollate FROM pg_database WHERE datname = 'qaitadan'")" \
  '^UTF8 (en_US|ru_RU)\.(utf8|UTF-8)$'
expect 'the database is empty' \
  "$(sql "$database" qaitadan -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")" '^0$'

# ─── 2. Первая выкатка ──────────────────────────────────────────────────────

expect 'the first release is deployed' "$(deploy)" '^0$'
log="$(cat "$root/deploy.log")"
expect 'migrations run before the application' "$log" 'Applying migrations'
expect 'the smoke test passes' "$log" 'Smoke: OK'
expect 'monitoring is started' \
  "$(docker inspect "$project-prometheus-1" "$project-alertmanager-1" --format '{{.State.Health.Status}}' | sort -u | xargs)" \
  '^healthy$'
expect "all $migrations migrations are applied" \
  "$(sql "$database" qaitadan -c \
    'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL')" \
  "^$migrations\$"
expect 'tables belong to app_migrator' \
  "$(sql "$database" qaitadan -c "SELECT DISTINCT tableowner FROM pg_tables WHERE schemaname = 'public'")" \
  '^app_migrator$'
expect 'the application cannot delete audit events' \
  "$(sql "$database" qaitadan -c "SELECT has_table_privilege('app_runtime', 'audit_log', 'DELETE')")" '^f$'
expect 'there are no users and no demo data: seed is not run' \
  "$(sql "$database" qaitadan -c \
    'SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM employees) + (SELECT count(*) FROM services)')" \
  '^0$'
expect 'required reference values come from the migrations' \
  "$(sql "$database" qaitadan -c 'SELECT count(*) > 0 FROM directions')" '^t$'

# ─── 3. Первые учётные записи ───────────────────────────────────────────────

expect 'create-user requires a reason' \
  "$(cli create-user --role CEO --email nobody@launch.test --name 'Без Основания' || true)" 'reason'

declare -A otp
for account in ADMIN:admin CEO:ceo OPERATIONS_DIRECTOR:ops; do
  role="${account%%:*}"
  email="${account#*:}@launch.test"
  output="$(cli create-user --role "$role" --email "$email" --name "$role Репетиции" --reason "$reason" || true)"
  expect "create-user creates $role" "$output" "^Roles: .+"
  otp[$email]="$(sed -n 's/^One-time password: //p' <<< "$output")"
  expect '  with a one-time password' "${otp[$email]}" '^.{12,}$'
done
expect 'the same email cannot be used twice' \
  "$(status cli create-user --role CEO --email ceo@launch.test --name 'Ещё Один' --reason "$reason")" '^1$'
expect 'each creation and its reason are in the audit log' \
  "$(sql "$database" qaitadan -v reason="$reason" <<< \
    "SELECT count(*) FROM audit_log WHERE action = 'CREATE' AND actor_user_id IS NULL AND reason = :'reason'")" \
  '^3$'
leaked="$(for password in "${otp[@]}"; do
  sql "$database" qaitadan -v otp="$password" <<'SQL'
SELECT (SELECT count(*) FROM users WHERE strpos(row_to_json(users)::text, :'otp') > 0)
     + (SELECT count(*) FROM audit_log WHERE strpos(row_to_json(audit_log)::text, :'otp') > 0);
SQL
  compose logs --no-color backend-a backend-b 2>&1 | grep -c -- "$password" || true
done | sort -u | xargs)"
expect 'one-time passwords are not stored or logged' "$leaked" '^0$'

# ─── 4. Первый вход и учётные записи сотрудников ────────────────────────────

first_sign_in ceo@launch.test "${otp[ceo@launch.test]}"
ceo="$token"
first_sign_in admin@launch.test "${otp[admin@launch.test]}"
admin="$token"
first_sign_in ops@launch.test "${otp[ops@launch.test]}"
ops="$token"

directions="$(api GET /references/directions "$ops")"
expect 'the operations director sees the directions' "$directions" '^200$'
direction="$(field '(.data.items // .data)[0].id' <<< "$directions")"
roles="$(api GET /roles "$ops")"
expect 'the operations director sees the roles' "$roles" '^200$'
sales_head_id="$(role_id 'РОП' <<< "$roles")"
team_lead_id="$(role_id 'Тимлид' <<< "$roles")"
financier_id="$(role_id 'Финансист' <<< "$roles")"

response="$(new_user "$ceo" rop@launch.test "$sales_head_id" "$direction")"
expect 'the CEO creates the head of sales' "$response" '^201$'
expect '  with a one-time password' "$response" '"oneTimePassword":"[^"]{12,}"'
expect 'the administrator creates a team lead' \
  "$(new_user "$admin" lead@launch.test "$team_lead_id" "$direction")" '^201$'
response="$(new_user "$admin" finance@launch.test "$financier_id")"
expect 'but not a financier: that is for the CEO and the operations director' \
  "$response" '^403$'
expect '  because the account level is protected' "$response" '"code":"MANAGEMENT_ACCOUNT_FORBIDDEN"'

# ─── 5. Бэкап и восстановление до ввода данных ──────────────────────────────

docker run --rm --entrypoint age-keygen qaitadan-backup:local > "$root/keys/age.key" 2> /dev/null
# Контейнер работает от другого пользователя, ключ одноразовый
chmod 755 "$root/keys"
chmod 644 "$root/keys/age.key"
docker run --detach --name "$s3_name" --network "$database" --volume /data/backups \
  "$s3_image" --port :7070 --access "$access_key" --secret "$secret_key" posix /data > /dev/null
s3_settings="BACKUP_S3_URL=http://$s3_name:7070/backups
BACKUP_S3_REGION=us-east-1
BACKUP_S3_ACCESS_KEY=$access_key
BACKUP_S3_SECRET_KEY=$secret_key"
# Без параметров Prisma: pg_dump их не понимает (restore-db.md)
cat > "$root/shared/env/backup.env" <<ENV
DATABASE_URL=postgresql://app_backup:$backup_password@database:5432/qaitadan
BACKUP_AGE_RECIPIENT=$(sed -n 's/^# public key: //p' "$root/keys/age.key")
$s3_settings
BACKUP_METRICS_URL=http://pushgateway:9091/metrics/job/backup
ENV

output="$(compose run --rm backup 2>&1 || true)"
expect 'the backup is uploaded' "$output" '^Backup is complete: '
archive="$(sed -n 's/^Backup is complete: \([^,]*\),.*/\1/p' <<< "$output")"
expect 'monitoring knows about it' \
  "$(docker exec "$project-pushgateway-1" wget -qO- http://127.0.0.1:9091/metrics \
    | grep -c '^qaitadan_backup_last_success_timestamp_seconds' || true)" '^[1-9]'

# Временная база для проверки, как в restore-db.md: отдельная сеть, данные в памяти
docker network create --internal "$restore_network" > /dev/null
docker network connect "$restore_network" "$s3_name"
docker run --detach --name "$restore_db" --network "$restore_network" --network-alias restore-db \
  --tmpfs /var/lib/postgresql/data --env POSTGRES_PASSWORD="$(secret)" \
  --env POSTGRES_DB=restored "$postgres_image" > /dev/null
wait_for_postgres "$restore_db"
sql "$restore_db" restored -q < "$infra/db/roles.sql" > /dev/null
set_passwords "$restore_db" restored
(
  umask 077
  cat > "$root/restore.env" <<ENV
MIGRATOR_DATABASE_URL=postgresql://app_migrator:$migrator_password@restore-db:5432/restored
RUNTIME_DATABASE_URL=postgresql://app_runtime:$runtime_password@restore-db:5432/restored
AGE_IDENTITY_FILE=/run/age.key
$s3_settings
ENV
)
chmod 644 "$root/restore.env"
expect 'the archive is restored into a separate database' \
  "$(docker run --rm --network "$restore_network" --read-only --tmpfs /tmp --cap-drop ALL \
    --env-file "$root/restore.env" --volume "$root/keys/age.key:/run/age.key:ro" \
    qaitadan-backup:local /app/infra/backup/restore.sh "$archive" 2>&1 | tail -n 1 || true)" \
  'Restore is complete: the data matches and the application is ready$'
expect 'all accounts are in the copy' \
  "$(sql "$restore_db" restored -c 'SELECT count(*) FROM users')" '^5$'

# ─── 6. Smoke-проверка и тестовый алерт ─────────────────────────────────────

expect 'the smoke test passes again' "$("$release/smoke.sh" "$url" 2>&1 || true)" 'Smoke: OK'
expect 'Prometheus collects all its targets' \
  "$(wait_for_metric 'sum(up)' 6)" '^6$'

docker run --detach --name "$telegram_name" --network "${project}_internal" \
  --volume "$infra/test/fake-telegram.cjs:/fake-telegram.cjs:ro" \
  qaitadan-backend:local node /fake-telegram.cjs > /dev/null
# Команда из incident.md, «Алерты не приходят»
compose exec -T alertmanager amtool alert add ChannelCheck severity=info environment=staging \
  --annotation summary='Проверка канала алертов' --alertmanager.url http://127.0.0.1:9093 > /dev/null
message=''
for _ in $(seq 40); do
  message="$(docker logs "$telegram_name" 2>&1 | grep sendMessage || true)"
  if [ -n "$message" ]; then break; fi
  sleep 2
done
expect 'the test alert reaches the Telegram chat' "$message" 'Проблема \[staging\]: ChannelCheck'

# ─── 7. Откат ───────────────────────────────────────────────────────────────

expect 'the first release has no previous one to roll back to' \
  "$("$root/current/deploy.sh" rollback 2>&1 || true)" 'There is no previous release'
# Реальных данных ещё нет, поэтому базу можно создать заново (§8.3, шаг 6)
compose stop backend-a backend-b > /dev/null 2>&1
create_database
expect 'a recreated empty database is deployed again' "$(deploy)" '^0$'
expect 'and it has no accounts left' \
  "$(sql "$database" qaitadan -c 'SELECT count(*) FROM users')" '^0$'

if [ "$failed" -ne 0 ]; then
  mask < "$root/deploy.log" | tail -n 30
  compose logs --no-color --tail 30 backend-a 2>&1 | mask || true
  echo 'First launch rehearsal: FAILED'
  exit 1
fi
echo 'First launch rehearsal: OK'
