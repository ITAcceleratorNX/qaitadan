#!/usr/bin/env bash
# Запускает тест в Linux-контейнере с доступом к Docker этой машины: deploy.sh написан для
# сервера и использует flock и GNU find, которых на Mac нет. Только для своей машины.
#   infra/test/in-linux.sh infra/test/deploy.test.sh
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
docker build --quiet --tag qaitadan-test-runner - > /dev/null <<'DOCKERFILE'
FROM docker:29-cli
RUN apk add --no-cache bash coreutils curl findutils flock grep jq sed
DOCKERFILE

# Путь внутри контейнера тот же, что снаружи: иначе Docker не найдёт подключаемые файлы
docker run --rm --network host \
  --volume /var/run/docker.sock:/var/run/docker.sock \
  --volume "$repo:$repo" --workdir "$repo" \
  --env STACK_URL=http://host.docker.internal:8080 \
  --env COMPOSE_PROJECT_NAME \
  qaitadan-test-runner bash "$@"
