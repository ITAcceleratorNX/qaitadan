#!/usr/bin/env bash
# Проверяет мониторинг (§13.2–§13.4 плана): правила алертов, сбор метрик на локальном стеке,
# доставку алерта в Telegram и настройки отчётов об ошибках фронтенда.
# Сначала запустите infra/local/up.sh. Telegram заменяет сервер в контейнере рядом.
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
env_dir="$infra/local/env"
project="${COMPOSE_PROJECT_NAME:-qaitadan-local}"
if [[ ! "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]]; then echo 'Invalid COMPOSE_PROJECT_NAME' >&2; exit 1; fi
export COMPOSE_PROJECT_NAME="$project"
url="${STACK_URL:-http://localhost:8080}"
telegram_name="$project-telegram"
monitoring=(prometheus alertmanager blackbox pushgateway)
failed=0

expect() {
  if grep --quiet --extended-regexp -- "$3" <<< "$2"; then
    echo "PASS  $1"
  else
    echo "FAIL  $1: expected /$3/, got:"
    tail -n 10 <<< "$2" | sed 's/^/      /'
    failed=1
  fi
}

compose() { "$infra/local/compose.sh" --profile monitoring "$@"; }

# Образ из compose.yml: версия обновляется в одном месте
image_of() { sed -n "s/^ *image: \\(prom\\/$1:.*\\)\$/\\1/p" "$infra/compose.yml"; }

# Запускает entrypoint с заглушкой вместо сервера: заглушка проверяет то, что он подготовил
# render <образ> <скрипт> <команда проверки> [параметры docker run…]
render() {
  local image="$1" script="$2" check="$3"
  shift 3
  docker run --rm "$@" --volume "$infra/monitoring:/etc/monitoring:ro" --entrypoint /bin/sh \
    "$image" -c "mkdir -p /tmp/bin
      printf '#!/bin/sh\nexec $check\n' > /tmp/bin/server
      chmod +x /tmp/bin/server
      ln -s server /tmp/bin/prometheus; ln -s server /tmp/bin/alertmanager
      PATH=/tmp/bin:\$PATH sh /etc/monitoring/$script" 2>&1
}

# Значение PromQL-запроса (первый ряд) из Prometheus внутри стека
query() {
  compose exec -T prometheus wget -qO- --post-data "query=$1" \
    http://127.0.0.1:9090/api/v1/query \
    | sed -n 's/.*"value":\[[^,]*,"\([^"]*\)"\].*/\1/p'
}

# Ждёт, пока запрос не вернёт значение; печатает последнее
wait_for() {
  local value='' _
  for _ in $(seq 60); do
    value="$(query "$1")"
    if [ "$value" = "$2" ]; then break; fi
    sleep 2
  done
  echo "$value"
}

cleanup() {
  local service
  docker rm --force "$telegram_name" > /dev/null 2>&1 || true
  for service in "${monitoring[@]}"; do
    docker rm --force "$project-$service-1" > /dev/null 2>&1 || true
    docker volume rm "${project}_${service}_data" > /dev/null 2>&1 || true
  done
  rm -f "$env_dir/alertmanager.env"
}
trap cleanup EXIT
cleanup

# ─── Правила и настройки ────────────────────────────────────────────────────

prometheus_image="$(image_of prometheus)"
alertmanager_image="$(image_of alertmanager)"

expect 'alert rules pass their tests' \
  "$(docker run --rm --volume "$infra/monitoring:/m:ro" --workdir /m --entrypoint promtool \
    "$prometheus_image" test rules alerts.test.yml 2>&1)" 'SUCCESS'
expect 'the production Prometheus config is valid' \
  "$(render "$prometheus_image" prometheus.sh 'promtool check config /tmp/prometheus.yml' \
    --env SITE_ADDRESS=crm.example.kz --env APP_ENVIRONMENT=production)" \
  'SUCCESS: /tmp/prometheus.yml is valid'
expect 'it probes the site over HTTPS' \
  "$(render "$prometheus_image" prometheus.sh 'cat /tmp/prometheus.yml' \
    --env SITE_ADDRESS=crm.example.kz)" "'https://crm.example.kz/api/v1/health/ready'"
expect 'a wrong site address is rejected' \
  "$(render "$prometheus_image" prometheus.sh true --env 'SITE_ADDRESS=a#b')" \
  'must be a domain name'
expect 'the Alertmanager config is valid' \
  "$(render "$alertmanager_image" alertmanager.sh 'amtool check-config /tmp/alertmanager.yml' \
    --env TELEGRAM_BOT_TOKEN=1:a --env TELEGRAM_CHAT_ID=-1)" 'SUCCESS'
expect 'Alertmanager does not start without the bot' \
  "$(render "$alertmanager_image" alertmanager.sh true --env TELEGRAM_CHAT_ID=-1)" \
  'TELEGRAM_BOT_TOKEN must look like'
expect 'a wrong chat id is rejected' \
  "$(render "$alertmanager_image" alertmanager.sh true \
    --env TELEGRAM_BOT_TOKEN=1:a --env 'TELEGRAM_CHAT_ID=1#x')" 'TELEGRAM_CHAT_ID must be a number'

# ─── Сбор метрик и алерты на работающем стеке ───────────────────────────────

# Сервер вместо Telegram: печатает каждое сообщение одной строкой
docker run --detach --name "$telegram_name" --network "${project}_internal" \
  qaitadan-backend:local node -e '
    require("node:http").createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const form = (req.headers["content-type"] || "").includes("json")
          ? JSON.parse(body || "{}")
          : Object.fromEntries(new URLSearchParams(body));
        console.log(JSON.stringify({ path: req.url, ...form }));
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: true, result: { message_id: 1, date: 0,
          chat: { id: -1001, type: "group" }, text: "" } }));
      });
    }).listen(8080);' > /dev/null

(
  umask 077
  cat > "$env_dir/alertmanager.env" <<ENV
TELEGRAM_BOT_TOKEN=123456:monitoring-test-token
TELEGRAM_CHAT_ID=-1001
TELEGRAM_API_URL=http://$telegram_name:8080
ENV
)
compose up --detach --wait --wait-timeout 90 "${monitoring[@]}" > /dev/null 2>&1 \
  || { compose logs --no-color --tail 30 "${monitoring[@]}"; exit 1; }

for service in "${monitoring[@]}"; do
  expect "$service does not run as root" "$(compose exec -T "$service" id -u)" '^65534$'
  expect "$service cannot change its files" \
    "$(compose exec -T "$service" touch /probe 2>&1 || true)" 'Read-only file system'
done
expect 'the bot token is not in the config or the environment' \
  "$(compose exec -T alertmanager sh -c \
    'cat /tmp/alertmanager.yml; tr "\0" "\n" < /proc/1/environ' | grep -c monitoring-test-token || true)" '^0$'

# Обе копии backend, Pushgateway и три проверки доступности
expect 'all targets are collected' "$(wait_for 'sum(up)' 6)" '^6$'
expect 'both instances and the site are ready' "$(wait_for 'sum(probe_success)' 3)" '^3$'
expect 'database connections are measured' "$(query 'max(db_connections_max)')" '^[1-9][0-9]*$'
expect 'API requests are measured' \
  "$(query 'sum(http_request_duration_seconds_count{job="backend"}) > 0')" '^[1-9]'
expect 'a healthy stack raises no alerts' \
  "$(query 'count(ALERTS{alertstate="firing"}) or vector(0)')" '^0$'

compose exec -T alertmanager amtool alert add MonitoringTest severity=info environment=local \
  --annotation=summary='Проверка канала алертов' --alertmanager.url=http://127.0.0.1:9093 > /dev/null
# Alertmanager ждёт 30 с, чтобы собрать одновременные алерты в одно сообщение
message=''
for _ in $(seq 30); do
  message="$(docker logs "$telegram_name" 2>&1 | grep sendMessage || true)"
  if [ -n "$message" ]; then break; fi
  sleep 2
done
expect 'a test alert reaches the Telegram chat' "$message" '"chat_id":"?-1001"?'
expect 'it says what happened and where' "$message" 'Проблема \[local\]: MonitoringTest.*Проверка канала алертов'
expect 'it is sent by the configured bot' "$message" '/bot123456:monitoring-test-token/sendMessage'

# ─── Отчёты об ошибках фронтенда ────────────────────────────────────────────

expect 'the frontend gets its settings' "$(curl --silent "$url/config.json")" \
  '^\{"sentryDsn":"","environment":"local"\}$'
expect 'without a DSN errors go nowhere' \
  "$(curl --silent --head "$url/" | grep -i '^content-security-policy')" "connect-src 'self' ;"
dsn='https://0123abcd@o1.ingest.sentry.io/42'
adapted="$(docker run --rm --env SITE_ADDRESS=:8080 --env "WEB_SENTRY_DSN=$dsn" \
  qaitadan-web:local caddy adapt --config /etc/caddy/Caddyfile 2>&1)"
expect 'with a DSN the browser may send errors there' "$adapted" \
  "connect-src 'self' https://o1.ingest.sentry.io;"
expect 'and the frontend learns the DSN' "$adapted" 'sentryDsn.{1,6}https://0123abcd@o1.ingest.sentry.io/42'
expect 'a DSN that could break the page is rejected' \
  "$(docker run --rm --env 'WEB_SENTRY_DSN=https://x"y@h/1' qaitadan-web:local true 2>&1 || true)" \
  'WEB_SENTRY_DSN must look like'
expect 'source maps are not published' \
  "$(compose exec -T web find /srv -name '*.map' | wc -l | xargs)" '^0$'
expect 'scripts carry debug ids for Sentry' \
  "$(compose exec -T web sh -c 'grep -l "//# debugId=" /srv/assets/*.js | wc -l')" '^ *[1-9]'
expect 'the backend knows its release' "$(compose exec -T backend-a printenv APP_RELEASE)" '^local$'
expect 'metrics are not published through the proxy' \
  "$(curl --silent "$url/metrics" | grep -c process_cpu_seconds_total || true)" '^0$'

if [ "$failed" -ne 0 ]; then
  compose logs --no-color --tail 20 "${monitoring[@]}" || true
  echo 'Monitoring test: FAILED'
  exit 1
fi
echo 'Monitoring test: OK'
