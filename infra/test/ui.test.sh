#!/usr/bin/env bash
# Сквозная проверка в браузере (Playwright): вход, создание услуги, обновление сессии,
# архив и выход. Сначала запустите infra/local/up.sh и npm ci: сценарий берётся
# из frontend/e2e, браузер — из закреплённого образа Playwright той же версии.
#   infra/test/ui.test.sh
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
url="${STACK_URL:-http://localhost:8080}"
# Версия образа равна версии @playwright/test во frontend/package.json
image=mcr.microsoft.com/playwright:v1.65.2-noble@sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5

# Пароль демо-пользователей создал up.sh; в командную строку он не попадает
SMOKE_PASSWORD="$(sed -n 's/^DEMO_PASSWORD=//p' "$repo/infra/local/env/seed.env")"
export SMOKE_PASSWORD

# На Linux контейнер работает в сети машины. В Docker Desktop (Mac) такой сети нет:
# адрес стенда внутри контейнера пересылается на машину (frontend/e2e/forward.ts)
network=(--network host)
forward=''
if [ "$(uname -s)" = Darwin ]; then
  network=()
  forward="host.docker.internal:${url##*:}"
fi

docker run --rm --init --ipc host ${network[@]+"${network[@]}"} \
  --user "$(id -u):$(id -g)" --env HOME=/tmp \
  --volume "$repo:/repo" --workdir /repo/frontend \
  --env CI --env SMOKE_PASSWORD --env NPM_CONFIG_UPDATE_NOTIFIER=false \
  --env SMOKE_URL="$url" --env SMOKE_FORWARD="$forward" \
  "$image" npx playwright test
