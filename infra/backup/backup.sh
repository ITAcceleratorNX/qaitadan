#!/bin/sh
# Ежедневный бэкап базы (§13.6 плана). Запускается в образе backup:
#   current/compose.sh run --rm backup
#
#   DATABASE_URL          роль app_backup, без параметров Prisma (?schema=…)
#   BACKUP_AGE_RECIPIENT  открытый ключ age. Закрытого на сервере нет: даже если сервер
#                         взломают, прошлые бэкапы не прочитать
#   BACKUP_S3_*           хранилище, см. s3.sh. Ключу хватает права PutObject: с ним
#                         нельзя удалить бэкапы. Старые удаляет правило самого хранилища
#
# Незашифрованные данные лежат только в /tmp контейнера, то есть в памяти, а не на диске.
set -eu
umask 077
# shellcheck source=SCRIPTDIR/s3.sh
. "$(dirname "$0")/s3.sh"
: "${DATABASE_URL:?}" "${BACKUP_AGE_RECIPIENT:?}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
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

echo "Backup is complete: $archive, $(stat -c %s "$work/$archive") bytes"
