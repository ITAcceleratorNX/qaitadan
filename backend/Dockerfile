# syntax=docker/dockerfile:1
# Образы backend (§14.2 плана). Собираются из корня репозитория:
#   docker build -f backend/Dockerfile --target runtime -t qaitadan-backend .
#
#   runtime   приложение и команды create-user, manage-user, db-snapshot, db-verify;
#   migrator  миграции и права ролей, запускается перед выкаткой;
#   backup    бэкап и проверка восстановления;
#   build     сборка с исходниками: только для демо-данных локального стека.

FROM node:24-alpine@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c AS base
# Базовый digest ещё содержит уязвимые Alpine-пакеты: применяем исправления
# до сборки всех целей. openssl нужен движкам Prisma.
RUN apk upgrade --no-cache && apk add --no-cache openssl
WORKDIR /app

# ─── Сборка ─────────────────────────────────────────────────────────────────

# package.json каждого пакета нужен npm, чтобы сверить их с package-lock.json.
# Корневой prepare настраивает git-хуки (husky): npm запускает его и здесь, где husky нет
FROM base AS manifests
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm pkg delete scripts.prepare

FROM manifests AS build
RUN npm ci --workspace backend
COPY backend backend
RUN npm run prisma:generate --workspace backend \
  && npm run build --workspace backend

# Скрипты установки выключены: bcrypt идёт с готовой сборкой для alpine, клиент Prisma
# копируется ниже. Чужой код при установке production-зависимостей не выполняется
FROM manifests AS prod-deps
RUN npm ci --workspace backend --omit=dev --omit=optional --ignore-scripts \
  && mkdir -p backend/node_modules
# Клиент Prisma сгенерирован по schema.prisma, без генерации там заглушка
COPY --from=build /app/node_modules/.prisma node_modules/.prisma

# Prisma CLI требует адаптер транзакций, но в работе её не использует. Приложению CLI
# не нужна: удаляем её вместе с пакетами, которые нужны только ей
FROM prod-deps AS runtime-deps
RUN find node_modules/@prisma -mindepth 1 -maxdepth 1 ! -name client -exec rm -r {} + \
  && rm -r node_modules/prisma node_modules/effect node_modules/fast-check

# ─── Образы ─────────────────────────────────────────────────────────────────

# tini передаёт SIGTERM процессу, и он успевает завершить запросы. npm не нужен.
# Файлы принадлежат root, а процесс работает от node и не может их изменить
FROM base AS release
ENV NODE_ENV=production
RUN apk add --no-cache tini \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /opt/yarn-*
WORKDIR /app/backend
ENTRYPOINT ["/sbin/tini", "--"]

FROM release AS migrator
COPY --from=prod-deps /app/node_modules /app/node_modules
# Движок миграций скачан при установке в build: мигратору не нужен доступ в интернет
COPY --from=build /app/node_modules/@prisma/engines /app/node_modules/@prisma/engines
COPY backend/package.json .
COPY backend/prisma/schema.prisma prisma/
COPY backend/prisma/migrations prisma/migrations
COPY infra/db/grants.sql infra/db/migrate.sh /app/infra/db/
USER node
CMD ["sh", "/app/infra/db/migrate.sh"]

FROM release AS runtime
COPY --from=runtime-deps /app/node_modules /app/node_modules
COPY --from=runtime-deps /app/backend/node_modules node_modules
COPY --from=build /app/backend/dist dist
COPY backend/package.json .
# Версия сборки (SHA коммита) в отчётах об ошибках, её задаёт infra/ci/images.sh
ARG RELEASE=local
ENV APP_RELEASE=$RELEASE
USER node
# 3000 — API, 9464 — метрики для Prometheus (только внутренняя сеть)
EXPOSE 3000 9464
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -qO /dev/null http://127.0.0.1:3000/api/v1/health/live
CMD ["node", "dist/main.js"]

FROM runtime AS backup
USER root
# Версия клиента — как у сервера: pg_dump не работает с сервером новее себя
RUN apk add --no-cache age curl postgresql16-client
COPY infra/backup /app/infra/backup
COPY infra/db/grants.sql /app/infra/db/
USER node
HEALTHCHECK NONE
CMD ["/app/infra/backup/backup.sh"]
