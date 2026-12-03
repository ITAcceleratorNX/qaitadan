#!/usr/bin/env bash
# Выкатывает релиз на сервер по SSH: копирует файлы infra/ и запускает там deploy.sh.
#   infra/ci/remote-deploy.sh <релиз> <release.env>
#
#   DEPLOY_HOST, DEPLOY_USER  сервер и пользователь из группы docker
#   DEPLOY_PORT               порт SSH, по умолчанию 22
#   DEPLOY_ROOT               папка на сервере, по умолчанию /opt/qaitadan
#   DEPLOY_SSH_KEY            закрытый ключ пользователя
#   DEPLOY_KNOWN_HOSTS        ключ сервера (вывод ssh-keyscan, сверенный вручную): без него
#                             вместо сервера мог бы ответить кто-то другой
#   REGISTRY, REGISTRY_USER, REGISTRY_TOKEN
#                             доступ к образам на время выкатки; на сервере не остаётся
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
release="${1:?usage: remote-deploy.sh <release> <release.env>}"
release_env="${2:?usage: remote-deploy.sh <release> <release.env>}"
: "${DEPLOY_HOST:?}" "${DEPLOY_USER:?}" "${DEPLOY_SSH_KEY:?}" "${DEPLOY_KNOWN_HOSTS:?}"
: "${REGISTRY:?}" "${REGISTRY_USER:?}" "${REGISTRY_TOKEN:?}"
root="${DEPLOY_ROOT:-/opt/qaitadan}"

# Имена уходят в команду на сервере: допускаем только безопасные символы
for value in "$release" "$root" "$REGISTRY" "$REGISTRY_USER"; do
  if [[ ! "$value" =~ ^[A-Za-z0-9._/:@-]+$ ]]; then
    echo "Unexpected characters in: $value" >&2
    exit 1
  fi
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
umask 077
printf '%s\n' "$DEPLOY_SSH_KEY" > "$work/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$work/known_hosts"

remote() {
  ssh -i "$work/key" -p "${DEPLOY_PORT:-22}" \
    -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 \
    -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$work/known_hosts" \
    "$DEPLOY_USER@$DEPLOY_HOST" "$@"
}

dir="$root/releases/$release"
cp "$release_env" "$work/release.env"
# Значения проверены выше, поэтому подставляются здесь, а не на сервере
# shellcheck disable=SC2029
tar -C "$infra" -cf - compose.yml compose.sh deploy.sh smoke.sh db monitoring systemd \
  -C "$work" release.env \
  | remote "mkdir -p '$dir' && tar -C '$dir' -xf -"

# Токен идёт через stdin, а файл с ним удаляется даже при ошибке
# shellcheck disable=SC2029
printf '%s' "$REGISTRY_TOKEN" | remote "
  set -eu
  export DOCKER_CONFIG=\$(mktemp -d)
  trap 'rm -rf \"\$DOCKER_CONFIG\"' EXIT
  docker login '$REGISTRY' --username '$REGISTRY_USER' --password-stdin > /dev/null
  '$dir/deploy.sh'
"
