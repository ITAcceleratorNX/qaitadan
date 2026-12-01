#!/usr/bin/env bash
# docker compose для локального стека: infra/local/compose.sh ps
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
exec docker compose \
  --env-file "$infra/local/env/stack.env" \
  -f "$infra/compose.yml" -f "$infra/compose.local.yml" "$@"
