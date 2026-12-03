#!/usr/bin/env bash
# Проверяет deploy.sh на локальном стеке под нагрузкой. Сначала запустите infra/local/up.sh.
# Нужен Linux, как на сервере. В CI тест запускается напрямую, на Mac — в контейнере:
#   infra/test/in-linux.sh infra/test/deploy.test.sh
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
project="${COMPOSE_PROJECT_NAME:-qaitadan-local}"
if [[ ! "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]]; then echo 'Invalid COMPOSE_PROJECT_NAME' >&2; exit 1; fi
export COMPOSE_PROJECT_NAME="$project"
load_name="$project-load"
root="$infra/local/env/deploy-test-$project"
url="${STACK_URL:-http://localhost:8080}"
failed=0

expect() {
  if [ "$2" = "$3" ]; then
    echo "PASS  $1"
  else
    echo "FAIL  $1: expected '$3', got '$2'"
    failed=1
  fi
}

# Метка отличает образ релиза, поэтому контейнер пересоздаётся, как при настоящей выкатке
image() {
  printf 'FROM qaitadan-%s:local\nLABEL release=%s\n%s\n' "$1" "$2" "${3:-}" \
    | docker build --quiet --tag "qaitadan-$1:$2" - > /dev/null
}

# release <релиз> <версия backend> <версия migrator> <версия web>
release() {
  local dir="$root/releases/$1"
  mkdir -p "$dir"
  cp "$infra"/{compose.yml,compose.sh,deploy.sh,smoke.sh} "$dir/"
  cp -R "$infra/monitoring" "$dir/"
  cat > "$dir/release.env" <<ENV
BACKEND_IMAGE=qaitadan-backend:$2
MIGRATOR_IMAGE=qaitadan-migrator:$3
WEB_IMAGE=qaitadan-web:$4
BACKUP_IMAGE=qaitadan-backup:local
ENV
}

# Код выхода выкатки; её вывод — в файле с именем релиза
deploy() {
  local status=0
  "$root/releases/$1/deploy.sh" > "$root/$1.log" 2>&1 || status=$?
  echo "$status"
}

# Каких образов из списка нет
missing() {
  local image
  for image in "$@"; do
    docker image inspect "$image" > /dev/null 2>&1 || echo "$image"
  done | xargs
}

link() { basename "$(readlink -f "$root/$1")"; }

monitoring=(prometheus alertmanager blackbox pushgateway)

# Состояние контейнеров мониторинга, без повторов
monitoring_health() {
  local service
  for service in "${monitoring[@]}"; do
    docker inspect "$project-$service-1" --format '{{.State.Health.Status}}' 2>&1
  done | sort -u | xargs
}

# Мониторинг этого теста: контейнеры и тома, по именам
remove_monitoring() {
  local service
  for service in "${monitoring[@]}"; do
    docker rm --force "$project-$service-1" > /dev/null 2>&1 || true
    docker volume rm "${project}_${service}_data" > /dev/null 2>&1 || true
  done
}

# Версии обоих экземпляров backend, которые сейчас работают
running() {
  docker inspect "$project-backend-a-1" "$project-backend-b-1" \
    --format '{{index .Config.Labels "release"}}' | sort -u | xargs
}

started_at() {
  docker inspect "$project-backend-a-1" --format '{{.State.StartedAt}}'
}

start_load() {
  docker run --detach --name "$load_name" --network "${project}_internal" \
    --env TARGET=http://web:8080 --volume "$infra/test/load.js:/load.js:ro" \
    qaitadan-backend:local node /load.js > /dev/null
  sleep 2
}

# Потерянные запросы; общее число запросов — на экран
stop_load() {
  local result
  docker stop "$load_name" > /dev/null
  result="$(docker logs "$load_name" 2>&1 | tail -1)"
  docker rm "$load_name" > /dev/null
  echo "      load: $result" >&2
  sed 's/.*"lost"://; s/}$//' <<< "$result"
}

# ─── Подготовка ─────────────────────────────────────────────────────────────

docker rm --force "$load_name" > /dev/null 2>&1 || true
remove_monitoring
rm -rf "$root"
mkdir -p "$root/shared/env" "$root/releases" "$root/bin"

# Тест работает с Docker этой машины, а на ней бывают и другие проекты. Если в deploy.sh
# появится prune, он не выполнится: обёртка запишет его в файл, и тест не пройдёт
cat > "$root/bin/docker" <<SH
#!/bin/sh
for arg in "\$@"; do
  if [ "\$arg" = prune ]; then echo "docker \$*" >> '$root/prune.log'; exit 1; fi
done
exec '$(command -v docker)' "\$@"
SH
chmod +x "$root/bin/docker"
export PATH="$root/bin:$PATH"
cp "$infra"/local/env/{app,migrator,backup}.env "$root/shared/env/"
# Алерты отправлять некуда: этот адрес не отвечает
cat > "$root/shared/env/alertmanager.env" <<'ENV'
TELEGRAM_BOT_TOKEN=1:deploy-test
TELEGRAM_CHAT_ID=1
TELEGRAM_API_URL=http://127.0.0.1:9
ENV
# Порт 9090 на машине разработчика часто занят
cat > "$root/shared/compose.override.yml" <<'YML'
services:
  web:
    ports: !override ['127.0.0.1:8080:8080']
  prometheus:
    ports: !reset []
YML
cat > "$root/shared/site.env" <<ENV
COMPOSE_PROJECT_NAME=$project
SITE_ADDRESS=:8080
SMOKE_URL=$url
# Чтобы потерянные запросы не смешались с отказами по лимиту; сам лимит проверяется ниже
API_RATE_LIMIT=1000000
ENV

image backend v0
image backend v1
image backend v2
image backend broken 'CMD ["node", "-e", "process.exit(1)"]'
image migrator broken 'CMD ["sh", "-c", "echo migration failed; exit 1"]'
image web v2

# Самый старый: вместе с остальными релизов станет шесть, а хранится пять
release r0 v0 local local
release r1 v1 local local
release r2 v2 local local
release r3-broken broken local local
release r4-migration v1 broken local
release r5-web v1 local v2

# ─── Проверки ───────────────────────────────────────────────────────────────

expect 'the first release is deployed' "$(deploy r1)" 0
expect 'both instances run it' "$(running)" v1
expect 'monitoring is started with it' "$(monitoring_health)" healthy

expect 'the oldest release is removed' \
  "$(find "$root/releases" -mindepth 1 -maxdepth 1 -printf '%f\n' | sort | xargs)" \
  'r1 r2 r3-broken r4-migration r5-web'
expect 'its own image is removed' "$(missing qaitadan-backend:v0)" qaitadan-backend:v0
expect 'images of other releases stay, even if they are not running' \
  "$(missing qaitadan-backend:v2 qaitadan-migrator:local qaitadan-backup:local)" ''

start_load
expect 'the next release is deployed under load' "$(deploy r2)" 0
expect 'no requests are lost during the update' "$(stop_load)" '{}'
expect 'both instances are updated' "$(running)" v2
expect 'current and previous are switched' "$(link current) $(link previous)" 'r2 r1'

start_load
expect 'a broken release is rejected' "$(deploy r3-broken)" 1
expect 'no requests are lost during the failed update' "$(stop_load)" '{}'
expect 'the working version is restored' "$(running) $(link current)" 'v2 r2'

started="$(started_at)"
expect 'a failed migration stops the deployment' "$(deploy r4-migration)" 1
# Бэкап не настроен (backup.env пуст), поэтому не удастся
echo BACKUP_BEFORE_DEPLOY=true >> "$root/shared/site.env"
expect 'a failed backup stops the deployment' "$(deploy r1)" 1
expect 'nothing is migrated after a failed backup' \
  "$(grep -c 'Applying migrations' "$root/r1.log")" 0
sed -i '/^BACKUP_BEFORE_DEPLOY/d' "$root/shared/site.env"
expect 'the application is not even restarted' "$(started_at)" "$started"

exec 8> "$root/deploy.lock"
flock 8
expect 'two deployments cannot run at once' "$(deploy r1)" 1
flock --unlock 8

rolled_back=0
"$root/current/deploy.sh" rollback > "$root/rollback.log" 2>&1 || rolled_back=$?
expect 'a manual rollback works' "$rolled_back" 0
expect 'the previous version is running' "$(running) $(link current) $(link previous)" 'v1 r1 r2'
expect 'monitoring runs after the rollback' "$(monitoring_health)" healthy

# web — один контейнер, поэтому при его обновлении перерыв неизбежен
start_load
expect 'a release with a new web image is deployed' "$(deploy r5-web)" 0
echo "INFO  lost while web restarts: $(stop_load)"

sed -i 's/^API_RATE_LIMIT=.*/API_RATE_LIMIT=20/' "$root/shared/site.env"
expect 'a lower request limit is deployed' "$(deploy r5-web)" 0
statuses="$(for _ in $(seq 30); do
  curl --silent --output /dev/null --write-out '%{http_code}\n' "$url/api/v1/employees"
done | sort | uniq -c | xargs)"
# Несколько запросов уже сделала smoke-проверка
expect 'requests above the limit get 429' "$(grep -o '429$' <<< "$statuses")" 429

expect 'unrelated images are never pruned' "$(cat "$root/prune.log" 2> /dev/null)" ''

if [ "$failed" -ne 0 ]; then
  tail -n 25 "$root"/*.log
fi

# Возвращаем обычный стек и убираем за собой
remove_monitoring
"$infra/local/compose.sh" up --detach --wait > /dev/null 2>&1
docker rmi --force qaitadan-backend:{v0,v1,v2,broken} qaitadan-migrator:broken qaitadan-web:v2 \
  > /dev/null 2>&1 || true
rm -rf "$root"

if [ "$failed" -ne 0 ]; then
  echo 'Deploy test: FAILED'
  exit 1
fi
echo 'Deploy test: OK'
