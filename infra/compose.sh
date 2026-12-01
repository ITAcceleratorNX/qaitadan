#!/usr/bin/env bash
# docker compose этого релиза на сервере (папки описаны в deploy.sh):
#   current/compose.sh ps
#   current/compose.sh logs --tail 100 backend-a
#   current/compose.sh run --rm backup
#   current/compose.sh run --rm backend-a node dist/cli/manage-user.js …
set -euo pipefail

release_dir="$(cd "$(dirname "$0")" && pwd -P)"
root="$(cd "$release_dir/../.." && pwd -P)"
files=(--file "$release_dir/compose.yml")

# Настройки, которые нужны только этому серверу
if [ -f "$root/shared/compose.override.yml" ]; then
  files+=(--file "$root/shared/compose.override.yml")
fi

ENV_DIR="$root/shared/env" exec docker compose \
  --env-file "$root/shared/site.env" --env-file "$release_dir/release.env" \
  "${files[@]}" "$@"
