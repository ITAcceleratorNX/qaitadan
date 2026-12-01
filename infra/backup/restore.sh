#!/bin/sh
# Восстановление из бэкапа (§13.6 плана). Ежемесячная проверка и настоящее восстановление —
# один и тот же скрипт. Порядок действий — docs/runbooks/restore-db.md.
#
#   restore.sh <архив>    путь к файлу или имя в хранилище
#
#   MIGRATOR_DATABASE_URL  ПУСТАЯ база под ролью app_migrator (роли создаёт roles.sql)
#   RUNTIME_DATABASE_URL   та же база под ролью app_runtime
#   AGE_IDENTITY_FILE      файл с закрытым ключом age
#   BACKUP_S3_*            хранилище (ключ с правом GetObject), если архив не скачан
#
# Восстанавливает, выдаёт права, сверяет данные со снимком и проверяет, что приложение
# запускается. Код выхода 1, если хотя бы что-то не сошлось.
set -eu
umask 077
dir="$(dirname "$0")"
# shellcheck source=SCRIPTDIR/s3.sh
. "$dir/s3.sh"
: "${1:?usage: restore.sh <archive>}"
: "${MIGRATOR_DATABASE_URL:?}" "${RUNTIME_DATABASE_URL:?}" "${AGE_IDENTITY_FILE:?}"

step() { echo "[$(date -u +%H:%M:%S)] $*"; }

# Рабочую базу восстановление не тронет: оно идёт только в пустую
tables="$(psql "$MIGRATOR_DATABASE_URL" -qtAXc \
  "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")"
if [ "$tables" != 0 ]; then
  echo "The target database is not empty: $tables tables. Restore into a new database" >&2
  exit 1
fi

work="$(mktemp -d)"
app=''
# shellcheck disable=SC2329 # вызывается через trap
cleanup() {
  if [ -n "$app" ]; then kill "$app" 2> /dev/null || true; fi
  rm -rf "$work"
}
trap cleanup EXIT

archive="$1"
if [ ! -f "$archive" ]; then
  step "Downloading $archive"
  s3 "$archive" --output "$work/archive.tar.age"
  archive="$work/archive.tar.age"
fi

# Сначала целиком в файл: age проверяет, что архив не изменён, и до конца файла это
# неизвестно. Иначе tar мог бы распаковать часть повреждённого архива
step 'Decrypting'
age --decrypt --identity "$AGE_IDENTITY_FILE" --output "$work/archive.tar" "$archive"
tar -C "$work" -xf "$work/archive.tar" snapshot.json database.dump

# Владелец и права берутся не из дампа: таблицы получает app_migrator, права — grants.sql
step 'Restoring'
pg_restore --dbname "$MIGRATOR_DATABASE_URL" --single-transaction --exit-on-error \
  --no-owner --no-privileges "$work/database.dump"
psql "$MIGRATOR_DATABASE_URL" -qXv ON_ERROR_STOP=1 -f "$dir/../db/grants.sql"

step 'Comparing with the snapshot taken before the dump'
DATABASE_URL="$MIGRATOR_DATABASE_URL" node dist/cli/db-verify.js --before "$work/snapshot.json"

step 'Starting the application as app_runtime'
DATABASE_URL="$RUNTIME_DATABASE_URL" JWT_SECRET="$(openssl rand -hex 32)" \
  NODE_ENV=test LOG_LEVEL=error node dist/main.js &
app=$!
for _ in $(seq 30); do
  if wget -qO /dev/null http://127.0.0.1:3000/api/v1/health/ready 2> /dev/null; then
    step 'Restore is complete: the data matches and the application is ready'
    exit 0
  fi
  sleep 1
done
echo 'The application is not ready with the restored database' >&2
exit 1
