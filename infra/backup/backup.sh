#!/bin/sh
# Ежедневный бэкап базы (§13.6 плана). Запускается в образе backup:
#   current/compose.sh run --rm backup
#
#   DATABASE_URL          роль app_backup, без параметров Prisma (?schema=…)
#   BACKUP_AGE_RECIPIENT  открытый ключ age. Закрытого на сервере нет: даже если сервер
#                         взломают, прошлые бэкапы не прочитать
#   BACKUP_S3_*           хранилище, см. s3.sh. Ключу хватает права PutObject: с ним
#                         нельзя удалить бэкапы. Старые удаляет правило самого хранилища
#   BACKUP_METRICS_URL    Pushgateway мониторинга: http://pushgateway:9091/metrics/job/backup.
#                         Если бэкап не удался или не запускался, придёт алерт (§13.4)
#
# Незашифрованные данные лежат только в /tmp контейнера, то есть в памяти, а не на диске.
set -eu
umask 077

# Результат для мониторинга. Его недоступность не отменяет бэкап: тогда придёт алерт
# о том, что бэкапа давно не было
report() {
  if [ -n "${BACKUP_METRICS_URL:-}" ]; then
    curl --silent --show-error --fail --max-time 10 --data-binary @- "$BACKUP_METRICS_URL" \
      || echo 'Could not report the result to monitoring' >&2
  fi
}

# Любая ошибка, в том числе в настройках ниже, отмечается в мониторинге
work=''
finish() {
  status=$?
  if [ -n "$work" ]; then rm -rf "$work"; fi
  if [ "$status" -ne 0 ]; then
    echo "qaitadan_backup_last_failure_timestamp_seconds $(date +%s)" | report
  fi
}
trap finish EXIT

# shellcheck source=SCRIPTDIR/s3.sh
. "$(dirname "$0")/s3.sh"
: "${DATABASE_URL:?}" "${BACKUP_AGE_RECIPIENT:?}"

work="$(mktemp -d)"
archive="qaitadan_$(date -u +%Y-%m-%d_%H%M%S).tar.age"

# Число строк и суммы по таблицам. restore.sh сверит с ними восстановленную базу, поэтому
# бэкап лучше делать ночью: правки между снимком и дампом выглядели бы как расхождения
node dist/cli/db-snapshot.js --out "$work/snapshot.json"

pg_dump --dbname "$DATABASE_URL" --format custom --file "$work/database.dump"
pg_restore --list "$work/database.dump" > /dev/null

tar -C "$work" -cf - snapshot.json database.dump \
  | age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$work/$archive"

# По контрольной сумме хранилище отклонит файл, повреждённый при передаче
checksum="$(openssl dgst -md5 -binary "$work/$archive" | openssl base64)"
s3 "$archive" --upload-file "$work/$archive" --header "Content-MD5: $checksum"

size="$(stat -c %s "$work/$archive")"
printf 'qaitadan_backup_last_success_timestamp_seconds %s\nqaitadan_backup_size_bytes %s\n' \
  "$(date +%s)" "$size" | report
echo "Backup is complete: $archive, $size bytes"
