#!/bin/sh
# Подставляет чат и адрес Telegram в alertmanager.yml и запускает Alertmanager.
#   TELEGRAM_BOT_TOKEN  токен бота от @BotFather
#   TELEGRAM_CHAT_ID    id чата команды, например -1001234567890
#   TELEGRAM_API_URL    адрес Bot API; меняют только тесты
# Токен попадает только в файл в памяти контейнера: в конфигурации и окружении его нет.
set -eu

fail() {
  echo "$1" >&2
  exit 1
}
valid() { printf '%s' "$1" | grep -qE "^($2)\$"; }

valid "${TELEGRAM_BOT_TOKEN:-}" '[0-9]+:[A-Za-z0-9_-]+' \
  || fail 'TELEGRAM_BOT_TOKEN must look like 123456:ABC-def (set in alertmanager.env)'
valid "${TELEGRAM_CHAT_ID:-}" '-?[0-9]+' \
  || fail 'TELEGRAM_CHAT_ID must be a number (set in alertmanager.env)'
api_url="${TELEGRAM_API_URL:-https://api.telegram.org}"
valid "$api_url" 'https?://[A-Za-z0-9.:-]+' || fail 'TELEGRAM_API_URL must be an address'

umask 077
mkdir -p /tmp/telegram
printf '%s' "$TELEGRAM_BOT_TOKEN" > /tmp/telegram/token
unset TELEGRAM_BOT_TOKEN
sed -e "s#__TELEGRAM_CHAT_ID__#$TELEGRAM_CHAT_ID#" -e "s#__TELEGRAM_API_URL__#$api_url#" \
  /etc/monitoring/alertmanager.yml > /tmp/alertmanager.yml
exec alertmanager --config.file=/tmp/alertmanager.yml --storage.path=/alertmanager \
  --cluster.listen-address= "$@"
