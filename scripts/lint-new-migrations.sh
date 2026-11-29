#!/usr/bin/env bash
# Линтит squawk-ом только миграции, добавленные относительно базовой ветки.
# Использование: scripts/lint-new-migrations.sh [base-ref]   (по умолчанию origin/feat/tz01-implementation)
set -euo pipefail

BASE_REF="${1:-origin/feat/tz01-implementation}"

files=()
while IFS= read -r file; do
  files+=("$file")
done < <(git diff --name-only --diff-filter=A "${BASE_REF}...HEAD" -- 'backend/prisma/migrations/*/migration.sql')

if [ "${#files[@]}" -eq 0 ]; then
  echo "squawk: новых миграций относительно ${BASE_REF} нет"
  exit 0
fi

echo "squawk: проверяю ${#files[@]} миграц.:"
printf '  %s\n' "${files[@]}"
npx --no -- squawk --config .squawk.toml "${files[@]}"
