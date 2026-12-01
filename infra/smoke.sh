#!/usr/bin/env bash
# Короткая проверка работающей системы снаружи: фронтенд, API, кеш и заголовки защиты.
# Ничего не меняет. Код выхода 1, если хотя бы одна проверка не прошла.
#   infra/smoke.sh https://crm.example.kz
set -uo pipefail

base="${1:?usage: smoke.sh <base-url>}"
failed=0
response="$(mktemp)"
trap 'rm -f "$response"' EXIT

# Заголовки и тело ответа — в $response
get() {
  curl --silent --show-error --include --max-time 10 "$base$1" > "$response" 2>&1
}

check() {
  local name="$1" pattern="$2"
  if grep --quiet --ignore-case --extended-regexp "$pattern" "$response"; then
    echo "  ok      $name"
  else
    echo "  FAILED  $name: expected /$pattern/, got: $(head -c 300 "$response" | tr -d '\r' | head -1)"
    failed=1
  fi
}

get /
check 'index.html opens' '^HTTP/[0-9.]+ 200'
check 'index.html is checked on every visit' '^cache-control: no-cache'
check 'index.html has a content security policy' "^content-security-policy: default-src 'none'"
check 'the page cannot be embedded' '^x-frame-options: DENY'
asset="$(grep --only-matching --extended-regexp '/assets/[^"]+\.js' "$response" | head -1)"

get /directories/services
check 'frontend routes open index.html' '<div id="root">'

get "${asset:-/no-script-in-index-html}"
check 'the script is cached for a year' '^cache-control: public, max-age=31536000, immutable'

get /assets/missing.js
check 'a missing file is 404, not index.html' '^HTTP/[0-9.]+ 404'
check 'the 404 is not cached' '^cache-control: no-store'

get /api/v1/health/ready
check 'the API, database and migrations are ready' '"status":"ok"'

get /api/v1/employees
check 'the API requires sign-in' '"code":"UNAUTHORIZED"'
check 'API responses are not cached' '^cache-control: no-store'

get /api/unknown
check 'an unknown API path is a JSON error' '"code":"NOT_FOUND"'

if [ "$failed" -eq 0 ]; then echo 'Smoke: OK'; else echo 'Smoke: FAILED'; fi
exit "$failed"
