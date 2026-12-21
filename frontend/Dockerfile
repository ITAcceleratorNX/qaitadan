# syntax=docker/dockerfile:1
# Образ web: статика фронтенда и reverse proxy (§14.2, §14.5 плана). Собирается из корня:
#   docker build -f frontend/Dockerfile -t qaitadan-web .

FROM node:24-alpine@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
# prepare настраивает git-хуки (husky), здесь они не нужны
RUN npm pkg delete scripts.prepare && npm ci --workspace frontend
COPY frontend frontend
RUN npm run build --workspace frontend

# Ограничения запросов нет в стандартной сборке Caddy. Плагин — от автора Caddy; закреплён
# коммитом, а хеш кода Go сверяет с публичным журналом sum.golang.org
# SETCAP=0: файл с правами на порты не запустится в контейнере с cap_drop: ALL.
# replace исправляют CVE-2026-78661 и CVE-2026-97044 (x/net), CVE-2026-116591
# (klauspost/compress). GOTOOLCHAIN собирает Caddy на Go 1.27.5 — исправления stdlib
# CVE-2026-97044, -97048, -97049, -97050, -97053; Go скачивает его и сверяет хеш с
# sum.golang.org. Всё это можно убрать, когда caddy-builder обновит Go, а Caddy —
# зависимости: лишнюю замену покажет проверка образа без этой строки (infra/ci/scan.sh)
FROM caddy:2.11.9-builder-alpine@sha256:86e132d1d6db8850352b2dbc15f82a4cb25363ac305ee41e11405873e5931f37 AS caddy
RUN GOTOOLCHAIN=go1.27.5 XCADDY_SETCAP=0 xcaddy build v2.11.9 \
  --with github.com/mholt/caddy-ratelimit@5625512f24f6f59d6f64fb3aafe5eecff0b286db \
  --replace golang.org/x/net=golang.org/x/net@v0.64.0 \
  --replace github.com/klauspost/compress=github.com/klauspost/compress@v1.20.2

FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=build /app/frontend/dist /srv
COPY infra/web/Caddyfile /etc/caddy/Caddyfile
# Процесс не от root. Порты 80 и 443 открыть можно: Docker разрешает это в контейнере.
# В /data — сертификаты: том получит владельца от этой папки
# Закреплённый базовый образ ещё не пересобран с исправлениями Alpine.
RUN apk upgrade --no-cache \
  && adduser -D -H -u 1000 web && chown -R web:web /data /config
USER web
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s \
  CMD wget -qO /dev/null http://127.0.0.1:8081/
