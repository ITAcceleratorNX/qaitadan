# Выкатка и откат

Как устроена поставка — §14 [плана](../../backend/docs/TZ01_ARCHITECTURE_AND_PLAN.md). Коротко:

1. Push в `main` запускает проверки, сборку образов и выкатку на staging. После успешной smoke-проверки образы получают отметку `staging-<SHA>`.
2. Production запускает человек: тег `vX.Y.Z` на этом же коммите, затем **Actions → Deploy → Run workflow** с этим тегом. Выкатываются образы с отметкой, то есть ровно та сборка, что прошла staging. Без отметки выкатка не начнётся.
3. На сервере `deploy.sh` делает бэкап (если включён), применяет миграции, по очереди обновляет `backend-a`, `backend-b` и `web`, затем запускает smoke-проверку. Если новая версия не работает, он сам возвращает предыдущую. Последним он обновляет мониторинг (§13 плана).

При обновлении backend запросы не теряются, а `web` перезапускается примерно за 0,1 с. Оба случая проверяет под нагрузкой `infra/test/deploy.test.sh`.

## Подготовка окружения

Один раз для staging и один раз для production. Секреты у них разные.

### 1. Сервер

- Дата-центр в Казахстане (§12.4 плана), x86-64, от 2 vCPU и 4 ГБ памяти, Debian 12+ или Ubuntu 24.04+.
- [Docker Engine](https://docs.docker.com/engine/install/) с плагином Compose 2.24 или новее. Ещё нужны bash, curl, flock и утилиты GNU (grep, sed, find, coreutils). В Debian и Ubuntu всё это обычно уже есть, curl при необходимости установите: `sudo apt install curl`.
- A-запись домена указывает на сервер. Снаружи открыты только 80/tcp, 443/tcp, 443/udp и SSH (лучше с ограниченных адресов).
- Вход по SSH только по ключу, автоматические обновления безопасности ОС включены.

Если перед сервером стоит балансировщик, сначала настройте `trusted_proxies` в `infra/web/Caddyfile` и `TRUST_PROXY=2` в `app.env`. Иначе система примет всех за один IP-адрес, и ограничения входа сработают неправильно.

```bash
sudo useradd --create-home --shell /bin/bash --groups docker deploy
sudo install -d -o deploy -g deploy /opt/qaitadan /opt/qaitadan/releases
sudo install -d -o deploy -g deploy -m 700 /opt/qaitadan/shared /opt/qaitadan/shared/env
```

Группа `docker` даёт права, равные root. Поэтому ключ пользователя `deploy` есть только у GitHub Actions.

### 2. База данных

Управляемый PostgreSQL 16 в той же приватной сети: доступа из интернета нет, TLS и PITR включены (хранение — не меньше 7 дней).

1. Создайте базу с кодировкой UTF-8 и локалью `ru_RU.UTF-8` или `en_US.UTF-8`. С локалью `C` не работает поиск по-русски без учёта регистра.
2. Под администратором выполните `infra/db/roles.sql` из репозитория. Скрипт можно запускать повторно:

   ```bash
   psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -f infra/db/roles.sql
   ```

3. Подключитесь под администратором и задайте разные пароли. `\password` отправляет серверу только хеш:

   ```
   \password app_migrator
   \password app_runtime
   \password app_backup
   ```

`app_readonly` видит зарплаты и личные данные в обход прав CRM. Вход под ней разрешают только по решению CEO или опер. директора: `ALTER ROLE app_readonly LOGIN`, затем `\password app_readonly`.

Права на таблицы вручную не выдаются: мигратор заново применяет `infra/db/grants.sql` при каждой выкатке.

### 3. Настройки на сервере

Файлы в `/opt/qaitadan/shared` создаёт пользователь `deploy` с правами `600`. `openssl rand -hex 32` создаёт случайный секрет. Пароли для строки подключения создавайте так же, из букв и цифр.

| Файл | Содержимое |
|---|---|
| `site.env` | `SITE_ADDRESS=crm.example.kz`, `APP_ENVIRONMENT=production` (или `staging`: так подписаны алерты и ошибки в Sentry), `WEB_SENTRY_DSN` — DSN проекта frontend (§5). Для production ещё `BACKUP_BEFORE_DEPLOY=true`. Необязательно: `API_RATE_LIMIT` (запросов в минуту с одного IP, по умолчанию 3000) |
| `env/app.env` | `NODE_ENV=production` (или `staging`), `DATABASE_URL` роли `app_runtime`, `JWT_SECRET`, `APP_ORIGIN=https://crm.example.kz`, `TRUST_PROXY=1`, `SENTRY_DSN` — DSN проекта backend (§5) |
| `env/migrator.env` | `DATABASE_URL` роли `app_migrator` |
| `env/backup.env` | См. [restore-db.md](restore-db.md). Пока бэкапов нет, нужен пустой файл |
| `env/alertmanager.env` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (§5). Без них мониторинг не запустится, и выкатка закончится ошибкой |

Строка подключения для `app.env` и `migrator.env`:

```
postgresql://app_runtime:ПАРОЛЬ@ХОСТ:5432/БАЗА?schema=public&sslmode=require&connection_limit=10
```

У `backend` два экземпляра, поэтому `connection_limit × 2` плюс запас для миграций и бэкапа должны быть не больше `max_connections` базы.

Настройки одного сервера, например другой предел памяти, — в `/opt/qaitadan/shared/compose.override.yml`.

### 4. GitHub

1. Репозиторий приватный. После первой публикации проверьте, что пакеты `qaitadan-*` в GHCR тоже приватные.
2. Создайте ключ только для этого окружения и добавьте открытую часть на сервер в `~deploy/.ssh/authorized_keys`:

   ```bash
   ssh-keygen -t ed25519 -N '' -C 'github-actions staging' -f deploy_key
   ```

3. Получите ключ сервера: `ssh-keyscan -t ed25519 crm.example.kz`. Сверьте его отпечаток с тем, что показывает сам сервер через консоль хостинга: `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Если отпечатки разные, дальше не продолжайте.
4. **Settings → Environments**: создайте `staging` и `production`.

   | Что | Имя | Значение |
   |---|---|---|
   | Variable | `DEPLOY_HOST`, `DEPLOY_USER` | Сервер, `deploy` |
   | Variable | `DEPLOY_PORT` | Только если порт SSH не 22 |
   | Variable | `DEPLOY_KNOWN_HOSTS` | Строка из `ssh-keyscan` |
   | Secret | `DEPLOY_SSH_KEY` | Закрытый ключ целиком. После этого удалите его с компьютера |

   Для `production` разрешите выкатку только с тегов `v*` и, если тариф позволяет, назначьте обязательных ревьюеров. Тег `v*` может создавать только тимлид (Rulesets).
5. Когда staging готов, добавьте переменную **репозитория** `STAGING_ENABLED=true`. До этого `main` только проверяется, а образы не публикуются.
6. Source maps для Sentry (§5) — переменные и секрет **репозитория**: `SENTRY_ORG`, `SENTRY_FRONTEND_PROJECT`, `SENTRY_URL` (например, `https://sentry.io` или адрес своего сервера) и секрет `SENTRY_AUTH_TOKEN` с правом `project:releases`. Без токена шаг пропускается: ошибки фронтенда приходят, но со строками собранного кода.

### 5. Мониторинг

Как он устроен — §13 плана. Prometheus, Alertmanager и проверки доступности работают на том же сервере и запускаются при выкатке.

1. **Telegram.** В [@BotFather](https://t.me/BotFather) создайте бота (`/newbot`), добавьте его в закрытую группу команды. Id группы: напишите в неё сообщение и откройте `https://api.telegram.org/bot<токен>/getUpdates`, нужен `chat.id` (у группы он отрицательный). Запишите в `env/alertmanager.env`:

   ```
   TELEGRAM_BOT_TOKEN=123456789:AA…
   TELEGRAM_CHAT_ID=-1001234567890
   ```

   Для staging — отдельная группа или хотя бы отдельный бот: так алерты staging не будят по ночам.
2. **Sentry.** Два проекта, `backend` (Node.js) и `frontend` (React), их DSN — в `SENTRY_DSN` и `WEB_SENTRY_DSN` (§3). В настройках организации включите **Data Scrubber**, а в каждом проекте укажите **Allowed Domains** = адрес сайта. Система сама не отправляет в Sentry тела запросов, cookie, параметры адреса и данные пользователя, кроме id (§13.3 плана). Где размещать Sentry — открытый вопрос §19.2 плана: пока он не решён, оставьте DSN пустыми, отчёты об ошибках тогда выключены.
3. **Бэкапы** сообщают результат мониторингу: в `env/backup.env` добавьте `BACKUP_METRICS_URL=http://pushgateway:9091/metrics/job/backup`.
4. **Внешняя проверка.** Если сервер недоступен целиком, его алерты не придут. Поэтому заведите бесплатную проверку `https://crm.example.kz/api/v1/health/ready` раз в минуту во внешнем сервисе (например, UptimeRobot или Better Stack) с уведомлением в ту же группу Telegram.
5. **Диск и нагрузка базы** — алерты у хостинга управляемой базы: свободного места меньше 20%, CPU больше 80% дольше 10 минут. Получатели — те же, что у алертов.

### 6. Первый запуск

1. Запустите выкатку: push в `main` для staging, тег и ручной запуск для production. Сертификат Caddy получит сам, для этого должен быть открыт порт 80.
2. Создайте первых пользователей (§8.3 плана). Пароли CEO и опер. директора видят только они сами:

   ```bash
   /opt/qaitadan/current/compose.sh run --rm backend-a node dist/cli/create-user.js \
     --role ADMIN --email ivan@agency.kz --name "Иван Петров" --reason "Первый запуск, согласовал CEO"
   ```

3. Настройте бэкапы и проверьте восстановление по [restore-db.md](restore-db.md) **до ввода реальных данных**.
4. Проверьте канал алертов: тестовый алерт из [incident.md](incident.md#3-алерты) должен прийти в группу примерно через 30 секунд. Ошибку в Sentry проверьте так: откройте сайт, в консоли браузера выполните `setTimeout(() => { throw new Error('Проверка Sentry') })`. Через минуту она появится в проекте `frontend`.

## Обычная выкатка

- **staging** — сам после мержа в `main`.
- **production** — когда на staging всё проверено:

  ```bash
  git tag -a v1.2.0 -m "v1.2.0" <SHA коммита, который сейчас на staging>
  ```

  ```bash
  git push origin v1.2.0
  ```

  Затем **Actions → Deploy → Run workflow**, в списке выберите тег. Если миграция не совместима с прежней версией приложения, выкатывайте в окно обслуживания (§8.3 плана).

## Проверка

```bash
/opt/qaitadan/current/compose.sh ps
/opt/qaitadan/current/compose.sh logs --tail 100 backend-a backend-b
/opt/qaitadan/current/smoke.sh https://crm.example.kz
readlink /opt/qaitadan/current
```

Состояние мониторинга и алертов — в Prometheus. Наружу он не открыт, подключайтесь через туннель SSH и откройте http://localhost:9090/alerts:

```bash
ssh -L 9090:127.0.0.1:9090 deploy@crm.example.kz
```

## Откат

```bash
/opt/qaitadan/current/deploy.sh rollback
```

Возвращает предыдущий релиз: образы и настройки из `infra/`. Его образы уже есть на сервере: там хранятся образы пяти последних релизов. **Не запускайте `docker image prune` и `docker system prune`:** они удалят незапущенные образы. Без них не сработают откат и ночной бэкап, а скачать их снова нельзя: доступа к реестру на сервере нет. Если это уже случилось, запустите выкатку из GitHub ещё раз. Повторный откат вернёт новый релиз обратно. **Миграции и данные не откатываются**, поэтому прежняя версия должна работать с новой схемой. Если не работает, исправляйте вперёд: новый PR и новая выкатка. Восстановление базы — крайний случай: данные, введённые после бэкапа, пропадут.

## Если выкатка не удалась

| Сообщение | Что произошло и что делать |
|---|---|
| `Another deployment is running` | Идёт другая выкатка, дождитесь её |
| `Backup failed: nothing has been changed` | Ничего не изменилось. Причина выше в журнале: хранилище, ключи или база. Не выключайте бэкап, чтобы пройти этот шаг |
| `Migrations must run as app_migrator` | В `migrator.env` указана другая роль |
| `Migration failed: the application has not been updated` | Приложение работает на прежней версии. Часть команд миграции могла примениться, см. ниже |
| `Deployment failed, returning to …` | Новая версия не запустилась или не прошла smoke-проверку, вернулась прежняя. Журнал новой версии — выше в выводе |
| `The previous release does not work either` | **Система не работает.** Чаще всего прежняя версия несовместима с новой схемой, либо недоступна база. Смотрите журнал: `current/compose.sh logs --tail 100` |
| `this commit has not passed staging` | Тег стоит не на том коммите, что прошёл staging |
| `Host key verification failed` | Ключ сервера не совпал с `DEPLOY_KNOWN_HOSTS`. Если сервер не переустанавливали, считайте это инцидентом безопасности |
| `Monitoring did not start` | Новая версия работает, но **алерты не приходят**. Выше в журнале — почему. Чаще всего нет `env/alertmanager.env` или в нём ошибка. Исправьте и запустите `current/deploy.sh` ещё раз |

**Неудачная миграция.** Пока она не разобрана, следующие выкатки будут останавливаться, а `/health/ready` может отвечать 503.

1. Найдите имя миграции в журнале и посмотрите, какие её команды применились.
2. Если не применилась ни одна, отметьте её как отменённую и выкатите исправление. Команду запускайте из папки **нового** релиза:

   ```bash
   /opt/qaitadan/releases/<SHA>/compose.sh run --rm migrator \
     node /app/node_modules/prisma/build/index.js migrate resolve --rolled-back <имя миграции>
   ```

3. Если часть команд применилась, сначала верните схему к исходному состоянию вручную, под `app_migrator` и вдвоём. Если данные могли пострадать, сначала [восстановите копию](restore-db.md) и сверьте её.

## Репетиция на своей машине

```bash
infra/local/up.sh                                  # весь стек: http://localhost:8080
infra/smoke.sh http://localhost:8080
infra/test/stack.test.sh                           # права процессов, роли базы, логи
infra/test/backup.test.sh                          # бэкап и восстановление
infra/test/in-linux.sh infra/test/deploy.test.sh   # выкатка под нагрузкой (на Linux — без in-linux.sh)
infra/test/monitoring.test.sh                      # алерты, метрики, доставка в Telegram, настройки Sentry
```

Если уже есть локальные данные другой ветки, используйте отдельный проект Compose. Перед запуском убедитесь, что порт 8080 свободен; сохранённые контейнеры и тома прежнего проекта не удаляйте:

```bash
export COMPOSE_PROJECT_NAME=qaitadan-check
infra/local/up.sh
infra/smoke.sh http://localhost:8080
infra/test/stack.test.sh
infra/test/backup.test.sh
infra/test/in-linux.sh infra/test/deploy.test.sh
infra/test/monitoring.test.sh
```

Имя должно начинаться со строчной латинской буквы/цифры и содержать только строчные латинские буквы, цифры, `_` и `-`. Тесты бэкапа/выкатки наследуют имя, используют собственные временные контейнеры, сеть и каталоги; Linux-обёртка передаёт его внутрь контейнера. Не запускайте два теста выкатки одновременно на одном Docker: порт 8080 и тестовые теги образов общие. Для остановки только выбранного стека: `infra/local/compose.sh stop` при том же COMPOSE_PROJECT_NAME. Очистка — только по точным именам собственных ресурсов, без prune.

## Соединения прокси и backend

Параметр `keepalive` в `infra/web/Caddyfile` равен 4 с — короче стандартного idle-таймаута Node (5 с). Иначе прокси может повторно использовать уже закрывающийся сокет и вернуть 502 на POST. [Документация Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#the-http-transport) описывает этот случай. После изменения любого из этих таймаутов запускайте `infra/test/proxy-keepalive.test.sh` (он также входит в `stack.test.sh`) и тест выкатки под нагрузкой. Проверка использует синтетический upstream в отдельной сети и не подключается к базе.

Образы Node/Caddy закреплены по digest. Пока официальные базовые образы не пересобраны с исправлениями Alpine, Dockerfile выполняет `apk upgrade --no-cache` перед созданием runtime-слоёв. Проверяйте Trivy все четыре поставляемых образа после сборки; между окружениями продвигается уже собранный артефакт. Обновления ОС попадут при новой сборке слоя, а не в работающий контейнер.
