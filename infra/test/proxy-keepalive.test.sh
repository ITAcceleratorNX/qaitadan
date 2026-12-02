#!/usr/bin/env bash
# Caddy должен выбрасывать idle-соединение раньше Node: иначе POST может получить 502.
# Нужны локальные образы web и backend. Отдельная сеть, база и порты хоста не используются.
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
name="${COMPOSE_PROJECT_NAME:-qaitadan}-keepalive-$$-$RANDOM"
backend=''
proxy=''
network=''
config="$(mktemp)"
cleanup() {
  if [ -n "$proxy" ]; then docker rm --force "$proxy" > /dev/null; fi
  if [ -n "$backend" ]; then docker rm --force "$backend" > /dev/null; fi
  if [ -n "$network" ]; then docker network rm "$network" > /dev/null; fi
  rm -f "$config"
}
trap cleanup EXIT
# Health-пробы каждые 2 с используют тот же пул и не дают сокетам стать idle.
# В этом эксперименте убираем только пробы, сохраняя настоящий transport из Caddyfile.
sed -E '/^[[:space:]]*health_(uri|interval|timeout)[[:space:]]/d' \
  "${PROXY_CONFIG_FILE:-$infra/web/Caddyfile}" > "$config"
chmod 644 "$config"
network="$(docker network create "$name")"
backend="$(docker run --detach --name "$name-backend" --network "$name" \
  --network-alias backend-a --network-alias backend-b \
  --volume "$infra/test/keepalive-backend.cjs:/keepalive-backend.cjs:ro" \
  qaitadan-backend:local node /keepalive-backend.cjs)"
proxy="$(docker run --detach --name "$name-web" --network "$name" --network-alias web \
  --volume "$config:/etc/caddy/Caddyfile:ro" \
  --env SITE_ADDRESS=:8080 --env API_RATE_LIMIT=1000000 qaitadan-web:local)"

# Оба адреса upstream ведут к одному серверу, но Caddy держит отдельный пул для каждого.
# После паузы ни одно прежнее соединение не должно использоваться повторно.
docker exec --interactive "$backend" node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
const url = 'http://web:8080/api/keepalive-check';
for (let attempt = 0; ; attempt++) {
  try {
    const res = await fetch(url);
    await res.arrayBuffer();
    if (res.ok) break;
  } catch {}
  assert(attempt < 30, 'proxy did not become ready');
  await setTimeout(1000);
}
async function connections() {
  const ids = new Set();
  for (let i = 0; i < 64; i++) {
    const response = await fetch(url, { method: 'POST', body: '{}' });
    assert.equal(response.status, 200);
    ids.add((await response.json()).connection);
  }
  return ids;
}
const before = await connections();
assert(before.size >= 2, 'both upstream pools must be exercised');
await setTimeout(4500);
const after = await connections();
for (const id of after) assert(!before.has(id), 'proxy reused a connection idle longer than 4 s');
console.log('Proxy keepalive test: OK');
JS
