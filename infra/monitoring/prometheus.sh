#!/bin/sh
# Подставляет адрес сайта и окружение в prometheus.yml и запускает Prometheus.
#   SITE_ADDRESS     как у web: домен сайта или :порт локального стека
#   APP_ENVIRONMENT  staging или production — метка у каждого алерта
set -eu

valid() { printf '%s' "$1" | grep -qE "^($2)\$"; }

if ! valid "${SITE_ADDRESS:-}" ':[0-9]+|[a-z0-9.-]+'; then
  echo 'SITE_ADDRESS must be a domain name or :port' >&2
  exit 1
fi
environment="${APP_ENVIRONMENT:-production}"
if ! valid "$environment" '[a-z0-9-]+'; then
  echo 'APP_ENVIRONMENT may contain only a-z, 0-9 and -' >&2
  exit 1
fi
case "$SITE_ADDRESS" in
  :*) site="http://web$SITE_ADDRESS" ;;
  *) site="https://$SITE_ADDRESS" ;;
esac

sed -e "s#__SITE_URL__#$site#" -e "s#__ENVIRONMENT__#$environment#" \
  /etc/monitoring/prometheus.yml > /tmp/prometheus.yml
exec prometheus --config.file=/tmp/prometheus.yml --storage.tsdb.path=/prometheus \
  --storage.tsdb.retention.time=15d "$@"
