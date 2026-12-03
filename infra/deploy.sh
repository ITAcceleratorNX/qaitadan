#!/usr/bin/env bash
# Выкатка на сервере (§14.4 плана). Запускает CI, инструкция — docs/runbooks/deploy.md.
#
#   releases/<релиз>/deploy.sh             выкатить этот релиз
#   current/deploy.sh rollback             вернуть предыдущий релиз
#
# Папка на сервере (обычно /opt/qaitadan):
#   shared/site.env        адрес сайта и настройки выкатки
#   shared/env/*.env       секреты, отдельный файл на каждый контейнер
#   releases/<релиз>/      файлы infra/ этого релиза и release.env с его образами
#   current, previous      ссылки на рабочий и предыдущий релизы
#
# Миграции не откатываются: старая версия приложения должна работать с новой схемой (§8.3).
set -euo pipefail

release_dir="$(cd "$(dirname "$0")" && pwd -P)"
root="$(cd "$release_dir/../.." && pwd -P)"
services=(backend-a backend-b web)
monitoring=(prometheus alertmanager blackbox pushgateway)
keep_releases=5

log() { echo "[$(date -u +%H:%M:%S)] $*"; }

# Выкатка и откат одновременно испортили бы друг друга
exec 9> "$root/deploy.lock"
if ! flock --nonblock 9; then
  log 'Another deployment is running'
  exit 1
fi

# Сервисы обновляются по очереди: пока один экземпляр перезапускается, отвечает другой
roll_out() {
  local dir="$1" service
  for service in "${services[@]}"; do
    log "Updating $service"
    "$dir/compose.sh" up --detach --no-deps --wait --wait-timeout 90 "$service" || return 1
  done
  log "Checking $SMOKE_URL"
  "$dir/smoke.sh" "$SMOKE_URL"
}

# Мониторинг обновляется после приложения: его сбой не откатывает выкатку, но завершает
# её с ошибкой, чтобы о нём узнали сразу, а не после пропущенного алерта
update_monitoring() {
  log 'Updating monitoring'
  if ! "$1/compose.sh" up --detach --no-deps --wait --wait-timeout 90 "${monitoring[@]}"; then
    "$1/compose.sh" logs --no-color --tail 20 "${monitoring[@]}" || true
    log 'Monitoring did not start: alerts are not sent, see docs/runbooks/incident.md'
    return 1
  fi
}

resolve() {
  if [ -e "$root/$1" ]; then (cd "$root/$1" && pwd -P); fi
}

point() {
  ln -sfn "$2" "$root/$1"
}

# Удаляет релиз и образы, которых нет в других релизах. Только по именам: docker image prune
# удалил бы всё, что сейчас не запущено. Без образов предыдущего релиза не сработал бы откат,
# без образа backup — ночной бэкап, а скачать их снова нельзя: доступа к реестру на сервере нет
remove_release() {
  local line
  local -a lines
  mapfile -t lines < <(grep '_IMAGE=' "$1/release.env")
  rm -r "$1"
  for line in "${lines[@]}"; do
    if ! grep --quiet --line-regexp --fixed-strings -- "$line" "$root"/releases/*/release.env; then
      docker image rm "${line#*=}" > /dev/null || true
    fi
  done
}

set -a
# shellcheck source=/dev/null
. "$root/shared/site.env"
set +a
: "${SITE_ADDRESS:?set in shared/site.env}"
SMOKE_URL="${SMOKE_URL:-https://$SITE_ADDRESS}"

current="$(resolve current)"

if [ "${1:-}" = rollback ]; then
  previous="$(resolve previous)"
  if [ -z "$previous" ]; then
    log 'There is no previous release'
    exit 1
  fi
  log "Rolling back to $(basename "$previous")"
  roll_out "$previous"
  point current "$previous"
  point previous "$current"
  log 'Rollback is complete'
  update_monitoring "$previous"
  exit 0
fi

log "Deploying $(basename "$release_dir")"
# Скачанное не запрашивается снова: релиз можно выкатить повторно и без доступа к реестру
"$release_dir/compose.sh" --profile tasks pull --quiet --policy missing

# Бэкап и миграции — до обновления приложения: если они не удались, оно работает как раньше
if [ "${BACKUP_BEFORE_DEPLOY:-false}" = true ]; then
  log 'Backing up the database'
  if ! "$release_dir/compose.sh" run --rm backup; then
    log 'Backup failed: nothing has been changed'
    exit 1
  fi
fi
log 'Applying migrations'
if ! "$release_dir/compose.sh" run --rm migrator; then
  log 'Migration failed: the application has not been updated, see docs/runbooks/deploy.md'
  exit 1
fi

if ! roll_out "$release_dir"; then
  "$release_dir/compose.sh" logs --no-color --tail 50 "${services[@]}" || true
  if [ -z "$current" ] || [ "$current" = "$release_dir" ]; then
    log 'Deployment failed, and there is no other release to return to'
    exit 1
  fi
  log "Deployment failed, returning to $(basename "$current")"
  roll_out "$current" || log 'The previous release does not work either: see docs/runbooks/deploy.md'
  exit 1
fi

if [ "$current" != "$release_dir" ]; then
  if [ -n "$current" ]; then point previous "$current"; fi
  point current "$release_dir"
fi
log 'Deployment is complete'

# Текущий и предыдущий релизы остаются всегда
previous="$(resolve previous)"
find "$root/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' \
  | sort --reverse --numeric-sort | tail --lines "+$((keep_releases + 1))" | cut -d ' ' -f 2- \
  | while read -r old; do
    if [ "$old" != "$release_dir" ] && [ "$old" != "$previous" ]; then remove_release "$old"; fi
  done

update_monitoring "$release_dir"
