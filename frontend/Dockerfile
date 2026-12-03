# syntax=docker/dockerfile:1
# Образ web: статика фронтенда и reverse proxy (§14.2, §14.5 плана). Собирается из корня:
#   docker build -f frontend/Dockerfile -t qaitadan-web .

# Связывает файлы сборки с их source maps (debug id), чтобы Sentry показывал исходный код.
# Работает без сети и токена: карты загружает в Sentry CI (infra/ci/sourcemaps.sh)
FROM getsentry/sentry-cli:3.8.2@sha256:633122f5fbd774716a0ebbcd7ece9c0584aa781cc61a84e7ce57964c635d6559 AS sentry-cli

FROM node:24-alpine@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
# prepare настраивает git-хуки (husky), здесь они не нужны
RUN npm pkg delete scripts.prepare && npm ci --workspace frontend
COPY frontend frontend
# Версия сборки (SHA коммита) попадает в отчёты об ошибках, её задаёт infra/ci/images.sh
ARG RELEASE=local
RUN VITE_RELEASE="$RELEASE" npm run build --workspace frontend
# Карты остаются в этой стадии: на сайт попадают файлы без них
COPY --from=sentry-cli /bin/sentry-cli /usr/local/bin/sentry-cli
RUN --network=none sentry-cli sourcemaps inject frontend/dist/assets \
  && mkdir site && cp -R frontend/dist/. site/ && find site -name '*.map' -delete

# Файлы сборки с картами для загрузки в Sentry, см. infra/ci/sourcemaps.sh
FROM scratch AS sourcemaps
COPY --from=build /app/frontend/dist/assets /

# Ограничения запросов нет в стандартной сборке Caddy. Плагин — от автора Caddy; закреплён
# коммитом, а хеш кода Go сверяет с публичным журналом sum.golang.org
# SETCAP=0: файл с правами на порты не запустится в контейнере с cap_drop: ALL.
# replace исправляет CVE-2026-78661. Его можно убрать, когда Caddy сам обновит x/net:
# лишнюю замену покажет проверка образа без этой строки (infra/ci/scan.sh)
FROM caddy:2.11.9-builder-alpine@sha256:86e132d1d6db8850352b2dbc15f82a4cb25363ac305ee41e11405873e5931f37 AS caddy
RUN XCADDY_SETCAP=0 xcaddy build v2.11.9 \
  --with github.com/mholt/caddy-ratelimit@5625512f24f6f59d6f64fb3aafe5eecff0b286db \
  --replace golang.org/x/net=golang.org/x/net@v0.62.0

FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=build /app/site /srv
COPY infra/web/Caddyfile /etc/caddy/Caddyfile
COPY infra/web/entrypoint.sh /usr/local/bin/web-entrypoint
# Процесс не от root. Порты 80 и 443 открыть можно: Docker разрешает это в контейнере.
# В /data — сертификаты: том получит владельца от этой папки
# Закреплённый базовый образ ещё не пересобран с исправлениями Alpine.
RUN apk upgrade --no-cache \
  && adduser -D -H -u 1000 web && chown -R web:web /data /config
USER web
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s \
  CMD wget -qO /dev/null http://127.0.0.1:8081/
ENTRYPOINT ["/usr/local/bin/web-entrypoint"]
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
