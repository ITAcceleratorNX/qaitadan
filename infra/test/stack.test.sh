#!/usr/bin/env bash
# Проверяет защиту работающего стека: права процессов, роли базы, логи, подмену IP.
# Сначала запустите infra/local/up.sh. Доступность и заголовки проверяет infra/smoke.sh.
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
url="${STACK_URL:-http://localhost:8080}"
env_dir="$infra/local/env"
failed=0

compose() { "$infra/local/compose.sh" "$@"; }

expect() {
  if [[ "$2" =~ $3 ]]; then
    echo "PASS  $1"
  else
    echo "FAIL  $1: expected /$3/, got '$2'"
    failed=1
  fi
}

sql() {
  compose exec -T postgres psql -U postgres -d qaitadan -qtAXc "$1"
}

for service in backend-a backend-b web; do
  expect "$service does not run as root" "$(compose exec -T "$service" id -u)" '^1000$'
  expect "$service cannot change its files" \
    "$(compose exec -T "$service" touch /probe 2>&1 || true)" 'Read-only file system'
  expect "$service has no extra privileges" \
    "$(compose exec -T "$service" sed -n 's/^\(CapEff\|NoNewPrivs\):[^0-9a-f]*//p' /proc/1/status | xargs)" \
    '^0000000000000000 1$'
done

expect 'the application has no npm and no Prisma CLI' \
  "$(compose exec -T backend-a sh -c \
    'command -v npm npx; ls -d /app/node_modules/prisma /app/node_modules/typescript 2> /dev/null; echo none')" \
  '^none$'

expect 'the application uses app_runtime' \
  "$(sql "SELECT string_agg(DISTINCT usename, ',') FROM pg_stat_activity
          WHERE datname = 'qaitadan' AND pid <> pg_backend_pid() AND usename <> 'postgres'")" \
  '^app_runtime$'
expect 'all tables belong to app_migrator' \
  "$(sql "SELECT string_agg(DISTINCT tableowner, ',') FROM pg_tables WHERE schemaname = 'public'")" \
  '^app_migrator$'

# Имя без кириллицы: в адресе она закодирована, и поиск её бы не нашёл
marker="Surname$RANDOM"
curl --silent --output /dev/null "$url/api/v1/employees?q=$marker"
sleep 1
expect 'search terms are not logged' \
  "$(compose logs --no-color 2>&1 | grep -c "$marker" || true)" '^0$'

expect 'the client cannot fake its IP' "$(
  curl --silent --output /dev/null --header 'X-Forwarded-For: 203.0.113.7' \
    --json '{"email":"ops@qaitadan.local","password":"wrong"}' "$url/api/v1/auth/login"
  sql "SELECT count(*) FILTER (WHERE ip = '203.0.113.7') || ' of ' || count(*)
       FROM audit_log WHERE action = 'LOGIN_FAILED'"
)" '^0 of [1-9]'

admin_url="postgresql://postgres:$(sed -n 's/^POSTGRES_PASSWORD=//p' "$env_dir/postgres.env")@postgres:5432/qaitadan"
expect 'migrations refuse to run as another role' \
  "$(compose run --rm --env DATABASE_URL="$admin_url" migrator 2>&1 || true)" \
  'Migrations must run as app_migrator, not as postgres'

if [ "$failed" -ne 0 ]; then
  echo 'Stack test: FAILED'
  exit 1
fi
"$infra/test/proxy-keepalive.test.sh"
echo 'Stack test: OK'
