#!/usr/bin/env bash
# Ищет в образах секреты и уязвимости high и critical, для которых есть исправление.
#   infra/ci/scan.sh <образ>…
#
# В марте 2026 года выпуски Trivy подменяли (CVE-2026-33634), поэтому образ закреплён по
# digest, а Trivy получает только файл с образом: ни Docker, ни репозитория, ни секретов
set -euo pipefail

trivy=ghcr.io/aquasecurity/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# Trivy работает от root, но без права обходить права файлов (--cap-drop ALL). На Linux
# каталог mktemp (0700) и архив docker save (0600) принадлежат пользователю CI, и Trivy
# их не откроет. Каталог открываем только для прохода, без списка файлов, архив — для чтения.
# На Mac ошибки не видно: Docker Desktop не применяет права к общим папкам
chmod 711 "$work"
failed=0

for image in "$@"; do
  echo "Scanning $image"
  docker save "$image" --output "$work/image.tar"
  chmod 644 "$work/image.tar"
  docker run --rm --cap-drop ALL --security-opt no-new-privileges \
    --volume "$work:/work:ro" --volume qaitadan-trivy-cache:/root/.cache "$trivy" \
    image --input /work/image.tar --scanners vuln,secret --severity HIGH,CRITICAL \
    --ignore-unfixed --exit-code 1 --table-mode detailed --no-progress --quiet || failed=1
done

exit "$failed"
