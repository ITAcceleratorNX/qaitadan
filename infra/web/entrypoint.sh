#!/bin/sh
# Проверяет настройки отчётов об ошибках и запускает Caddy (infra/web/Caddyfile).
#
#   WEB_SENTRY_DSN      DSN проекта фронтенда в Sentry или GlitchTip; пусто — не отправлять
#   SENTRY_ENVIRONMENT  окружение в отчётах: staging или production
#
# Значения попадают в /config.json и в заголовок CSP, поэтому допускаются только символы,
# которые не могут их испортить. SENTRY_ORIGIN — адрес приёма ошибок для connect-src.
set -eu

dsn="${WEB_SENTRY_DSN:-}"
SENTRY_ORIGIN=''
if [ -n "$dsn" ]; then
  SENTRY_ORIGIN="$(printf '%s' "$dsn" \
    | sed -nE 's#^(https?://)[0-9a-f]+@([a-z0-9.-]+(:[0-9]+)?)/[0-9]+$#\1\2#p')"
  if [ -z "$SENTRY_ORIGIN" ]; then
    echo 'WEB_SENTRY_DSN must look like https://<key>@<host>/<project>' >&2
    exit 1
  fi
fi

environment="${SENTRY_ENVIRONMENT:-production}"
case "$environment" in
  *[!a-z0-9-]*)
    echo 'SENTRY_ENVIRONMENT may contain only a-z, 0-9 and -' >&2
    exit 1
    ;;
esac

export WEB_SENTRY_DSN="$dsn" SENTRY_ENVIRONMENT="$environment" SENTRY_ORIGIN
exec "$@"
