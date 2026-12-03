#!/usr/bin/env bash
# Проверяет бэкап и восстановление на локальном стеке: настоящий S3-протокол, шифрование,
# пустая база и отказы, из-за которых бэкап оказался бы бесполезным.
# Сначала запустите infra/local/up.sh.
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
env_dir="$infra/local/env"
project="${COMPOSE_PROJECT_NAME:-qaitadan-local}"
if [[ ! "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]]; then echo 'Invalid COMPOSE_PROJECT_NAME' >&2; exit 1; fi
export COMPOSE_PROJECT_NAME="$project"
s3_name="$project-s3"
push_name="$project-pushgateway"
# Тот же образ, что в стеке: его версию обновляют в одном месте
push_image="$(sed -n 's/^ *image: \(prom\/pushgateway:.*\)$/\1/p' "$infra/compose.yml")"
work="$env_dir/backup-test-$project"
network="${project}_internal"
s3_image=ghcr.io/versity/versitygw:v1.11.0@sha256:8319a530d08d537426e2f855bae5280709795dc73a3f0c347973ef915d6343c5
failed=0

expect() {
  if grep --quiet --extended-regexp "$3" <<< "$2"; then
    echo "PASS  $1"
  else
    echo "FAIL  $1: expected /$3/, got:"
    tail -n 15 <<< "$2" | sed 's/^/      /'
    failed=1
  fi
}

# Вывод команды. Ошибка без ненулевого кода выхода осталась бы незамеченной, поэтому
# успешная команда с текстом ошибки проверку не пройдёт
result() {
  local output status=0
  output="$("$@" 2>&1)" || status=$?
  if [ "$status" -eq 0 ]; then
    grep --invert-match --extended-regexp 'PROBLEM|is not empty|failed|denied' <<< "$output" || true
  else
    echo "$output"
  fi
}

sql() {
  "$infra/local/compose.sh" exec -T postgres psql -U postgres -d "$1" -qtAXv ON_ERROR_STOP=1 "${@:2}"
}

url_for() { echo "postgresql://$1:$role_password@postgres:5432/$2"; }

# Значение, которое бэкап отправил в мониторинг; пусто, если его нет
pushed() {
  docker exec "$push_name" wget -qO- http://127.0.0.1:9091/metrics \
    | awk -v name="$1" '$1 ~ "^" name "[{ ]" { printf "%d", $2 }'
}

# backup [параметры docker run…]
backup() {
  docker run --rm --network "$network" --read-only --tmpfs /tmp --cap-drop ALL \
    --env-file "$work/backup.env" "$@" qaitadan-backup:local
}

# restore <база> <архив> [параметры docker run…]
restore() {
  local database="$1" archive="$2"
  shift 2
  docker run --rm --network "$network" --read-only --tmpfs /tmp --cap-drop ALL \
    --env-file "$work/backup.env" --volume "$work/keys:/keys:ro" \
    --env MIGRATOR_DATABASE_URL="$(url_for app_migrator "$database")" \
    --env RUNTIME_DATABASE_URL="$(url_for app_runtime "$database")" \
    --env AGE_IDENTITY_FILE=/keys/age.key "$@" \
    qaitadan-backup:local /app/infra/backup/restore.sh "$archive"
}

new_database() {
  sql postgres -c "DROP DATABASE IF EXISTS $1 WITH (FORCE)" -c "CREATE DATABASE $1"
  sql "$1" < "$infra/db/roles.sql"
}

# ─── Подготовка: хранилище, ключи и база ────────────────────────────────────

cleanup() { docker rm --force --volumes "$s3_name" "$push_name" > /dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
rm -rf "$work"
mkdir -p "$work/keys"
role_password="$(sed -n 's/^ROLE_PASSWORD=//p' "$env_dir/postgres.env")"
access_key="$(openssl rand -hex 8)"
secret_key="$(openssl rand -hex 16)"

for key in age other; do
  docker run --rm --entrypoint age-keygen qaitadan-backup:local > "$work/keys/$key.key" 2> /dev/null
done
# Контейнер работает от другого пользователя, ключи одноразовые
chmod 755 "$work" "$work/keys"
chmod 644 "$work"/keys/*

docker run --detach --name "$s3_name" --network "$network" --volume /data/backups \
  "$s3_image" --port :7070 --access "$access_key" --secret "$secret_key" posix /data > /dev/null
docker run --detach --name "$push_name" --network "$network" "$push_image" > /dev/null
cat > "$work/backup.env" <<ENV
DATABASE_URL=$(url_for app_backup qaitadan)
BACKUP_AGE_RECIPIENT=$(sed -n 's/^# public key: //p' "$work/keys/age.key")
BACKUP_S3_URL=http://${s3_name}:7070/backups
BACKUP_S3_REGION=us-east-1
BACKUP_S3_ACCESS_KEY=$access_key
BACKUP_S3_SECRET_KEY=$secret_key
BACKUP_METRICS_URL=http://${push_name}:9091/metrics/job/backup
ENV

# ─── Бэкап ──────────────────────────────────────────────────────────────────

output="$(result backup)"
expect 'the backup is uploaded' "$output" '^Backup is complete: .* bytes'
archive="$(sed -n 's/^Backup is complete: \([^,]*\),.*/\1/p' <<< "$output")"
docker cp --quiet "$s3_name:/data/backups/$archive" "$work/archive.age"
expect 'the archive is encrypted' "$(head -c 21 "$work/archive.age")" '^age-encryption.org/v1'
success="$(pushed qaitadan_backup_last_success_timestamp_seconds)"
expect 'monitoring receives the time of the backup' "$((success - $(date +%s)))" '^-?[0-9]{1,2}$'
expect 'and its size' "$(pushed qaitadan_backup_size_bytes)" "^$(wc -c < "$work/archive.age" | xargs)\$"
expect 'a successful backup is not reported as a failure' \
  "$(pushed qaitadan_backup_last_failure_timestamp_seconds)" '^$'

expect 'wrong storage keys stop the backup' \
  "$(result backup --env BACKUP_S3_SECRET_KEY=wrong)" 'SignatureDoesNotMatch'
expect 'a wrong database password stops the backup' \
  "$(result backup --env DATABASE_URL=postgresql://app_backup:wrong@postgres:5432/qaitadan)" \
  'Authentication failed'
expect 'failed backups upload nothing' \
  "$(docker exec "$s3_name" ls /data/backups | wc -l | xargs)" '^1$'
expect 'monitoring learns about the failure' \
  "$(($(pushed qaitadan_backup_last_failure_timestamp_seconds) + 0 >= success))" '^1$'
expect 'and still knows the last success' \
  "$(pushed qaitadan_backup_last_success_timestamp_seconds)" "^$success\$"

# ─── Восстановление ─────────────────────────────────────────────────────────

new_database restored
expect 'the backup is restored from the storage' "$(result restore restored "$archive")" \
  'Restore is complete: the data matches and the application is ready'
expect 'the data is really there' \
  "$(sql restored -c "SELECT count(DISTINCT full_name) FROM employees WHERE full_name IN ('Айгуль Нурланова','Ерлан Беков')")" \
  '^2$'
expect 'tables belong to app_migrator' \
  "$(sql restored -c "SELECT DISTINCT tableowner FROM pg_tables WHERE schemaname = 'public'")" \
  '^app_migrator$'
expect 'the application still cannot delete audit events' \
  "$(sql restored -c "SELECT has_table_privilege('app_runtime', 'audit_log', 'DELETE')")" '^f$'

expect 'a database with data is not overwritten' \
  "$(result restore restored "$archive")" 'is not empty.*'
expect 'the live database is not overwritten' \
  "$(result restore qaitadan "$archive")" 'is not empty.*'

new_database restored
expect 'another key cannot open the archive' \
  "$(result restore restored "$archive" --env AGE_IDENTITY_FILE=/keys/other.key)" \
  'no identity matched'

# Изменённый байт в конце: расшифровывается почти весь архив, но не весь
cp "$work/archive.age" "$work/keys/damaged.age"
printf '\xff' | dd of="$work/keys/damaged.age" bs=1 conv=notrunc status=none \
  seek="$(($(wc -c < "$work/keys/damaged.age") - 20))"
expect 'a damaged archive is rejected' \
  "$(result restore restored /keys/damaged.age)" 'failed to decrypt'
expect 'failed restores leave the database empty' \
  "$(sql restored -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")" '^0$'

# Дамп без части данных: снимок из другого, полного архива должен это заметить
docker run --rm --volume "$work:/work" --user "$(id -u)" --entrypoint sh qaitadan-backup:local -c '
  set -eu; cd /work; age -d -i keys/age.key archive.age | tar -xf - snapshot.json database.dump
  sed "s/\"rows\": 2,/\"rows\": 3,/" snapshot.json > changed.json && mv changed.json snapshot.json
  tar -cf - snapshot.json database.dump \
    | age -r "$(sed -n "s/^# public key: //p" keys/age.key)" -o keys/incomplete.age
  rm snapshot.json database.dump; chmod 644 keys/incomplete.age'
expect 'lost rows are detected' "$(result restore restored /keys/incomplete.age)" 'PROBLEM.*'

sql postgres -c 'DROP DATABASE IF EXISTS restored WITH (FORCE)'
rm -rf "$work"

if [ "$failed" -ne 0 ]; then
  echo 'Backup test: FAILED'
  exit 1
fi
echo 'Backup test: OK'
