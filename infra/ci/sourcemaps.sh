#!/usr/bin/env bash
# Загружает source maps фронтенда в Sentry (§13.3 плана): в стеке ошибки будет исходный код.
#   infra/ci/sourcemaps.sh <релиз>
#
#   SENTRY_AUTH_TOKEN          токен с правом project:releases, только в CI
#   SENTRY_ORG, SENTRY_PROJECT организация и проект фронтенда
#   SENTRY_URL                 сервер; по умолчанию https://sentry.io/, для GlitchTip — свой
#
# Карты берутся из той же сборки, что образ web (цель sourcemaps в frontend/Dockerfile),
# поэтому debug id в файлах сайта и в картах совпадают. На сайт карты не попадают.
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
release="${1:?usage: sourcemaps.sh <release>}"
: "${SENTRY_AUTH_TOKEN:?}" "${SENTRY_ORG:?}" "${SENTRY_PROJECT:?}"
export SENTRY_URL="${SENTRY_URL:-https://sentry.io/}"
# Тот же sentry-cli, что встраивал debug id при сборке
cli="$(sed -n 's/^FROM \(getsentry\/sentry-cli:[^ ]*\) AS sentry-cli$/\1/p' "$repo/frontend/Dockerfile")"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

docker build --file "$repo/frontend/Dockerfile" --target sourcemaps \
  --build-arg "RELEASE=$release" --output "type=local,dest=$work" "$repo"
# Токен передаётся через окружение: в списке процессов и в логе его не видно
docker run --rm --volume "$work:/assets:ro" \
  --env SENTRY_AUTH_TOKEN --env SENTRY_ORG --env SENTRY_PROJECT --env SENTRY_URL \
  "$cli" sourcemaps upload --release "$release" /assets
