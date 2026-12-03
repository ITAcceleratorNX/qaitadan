#!/usr/bin/env bash
# Образы релиза: собираются один раз, и в production уходит та же сборка, что прошла
# staging (§14.4 плана). Список образов с digest печатается в формате release.env.
#
#   images.sh publish <префикс> <релиз>          собрать, проверить и опубликовать
#   images.sh approve <префикс> <релиз> <файл>   отметить: релиз из файла прошёл staging
#   images.sh approved <префикс> <релиз>         найти образы релиза, прошедшего staging
#
# Префикс — реестр и начало имени: ghcr.io/org/qaitadan. Релиз — SHA коммита.
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
action="${1:?usage: images.sh publish|approve|approved <prefix> <release>}"
prefix="${2:?}"
release="${3:?}"

images=(backend migrator backup web)
variable() { echo "$(tr "[:lower:]" "[:upper:]" <<< "$1")_IMAGE"; }

# Версия сборки (SHA) попадает в отчёты об ошибках backend и фронтенда
build() {
  local args=(--build-arg "RELEASE=$release" --tag "$2")
  case "$1" in
    web) docker build --file "$repo/frontend/Dockerfile" "${args[@]}" "$repo" ;;
    # Образ приложения называется backend, а в Dockerfile это цель runtime
    backend) docker build --file "$repo/backend/Dockerfile" --target runtime "${args[@]}" "$repo" ;;
    *) docker build --file "$repo/backend/Dockerfile" --target "$1" "${args[@]}" "$repo" ;;
  esac
}

# Без json команда вместо digest печатает полное описание образа
digest() {
  local found
  found="$(docker buildx imagetools inspect "$1" --format '{{json .Manifest.Digest}}' | tr -d '"')"
  if [[ ! "$found" =~ ^sha256:[0-9a-f]{64}$ ]]; then
    echo "Cannot find the digest of $1" >&2
    return 1
  fi
  echo "$found"
}

case "$action" in
  publish)
    tags=()
    for image in "${images[@]}"; do
      tag="$prefix-$image:$release"
      build "$image" "$tag" >&2
      tags+=("$tag")
    done
    # Непроверенный образ в реестр не попадёт
    "$repo/infra/ci/scan.sh" "${tags[@]}" >&2
    for image in "${images[@]}"; do
      docker push "$prefix-$image:$release" >&2
      # Отдельной строкой: ошибка внутри echo не остановила бы скрипт
      published="$(digest "$prefix-$image:$release")"
      echo "$(variable "$image")=$prefix-$image@$published"
    done
    ;;

  approve)
    file="${4:?usage: images.sh approve <prefix> <release> <release.env>}"
    for image in "${images[@]}"; do
      source="$(sed -n "s/^$(variable "$image")=//p" "$file")"
      docker buildx imagetools create --tag "$prefix-$image:staging-$release" "$source"
    done
    ;;

  approved)
    for image in "${images[@]}"; do
      tag="$prefix-$image:staging-$release"
      if ! found="$(digest "$tag" 2> /dev/null)"; then
        echo "$tag is not found: this commit has not passed staging" >&2
        exit 1
      fi
      echo "$(variable "$image")=$prefix-$image@$found"
    done
    ;;

  *)
    echo "Unknown action: $action" >&2
    exit 1
    ;;
esac
