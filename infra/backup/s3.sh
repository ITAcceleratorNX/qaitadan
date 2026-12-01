# shellcheck shell=sh
# Запросы к S3-совместимому хранилищу. Подключается из backup.sh и restore.sh.
#   BACKUP_S3_URL         адрес папки: https://s3.example.kz/bucket/qaitadan
#   BACKUP_S3_REGION      регион хранилища
#   BACKUP_S3_ACCESS_KEY, BACKUP_S3_SECRET_KEY

# s3 <имя файла> [параметры curl]. Ключи идут через stdin: в списке процессов их не видно
s3() {
  object="$1"
  shift
  printf 'user = "%s:%s"\n' "$BACKUP_S3_ACCESS_KEY" "$BACKUP_S3_SECRET_KEY" \
    | curl --config - --aws-sigv4 "aws:amz:$BACKUP_S3_REGION:s3" \
      --fail-with-body --silent --show-error --max-time 1800 \
      "$@" "$BACKUP_S3_URL/$object"
}
