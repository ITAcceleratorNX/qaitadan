# Qaitadan CRM — правила проекта для Claude Code

## Git

- **Коммиты — без трейлера `Co-Authored-By`.** Это глобальное правило проекта, оно действует для всех коммитов.
- **Push, создание PR и merge в удалённый репозиторий делает тимлид сам.** Claude работает только локально: создаёт ветки и коммиты, но не пушит, не открывает PR и не мержит.
- Сообщения коммитов — Conventional Commits, их проверяет commitlint: `feat(sales): deals and stage history`.
- Ветки задач ТЗ №1 создаются от `feat/tz01-implementation`, имя — `<type>/tz01-pr-<id>-<name>` (список — §17.1 плана).

## Как работаем

- План, архитектура и стандарты: [`backend/docs/TZ01_ARCHITECTURE_AND_PLAN.md`](backend/docs/TZ01_ARCHITECTURE_AND_PLAN.md). Стандарт кода — §11, чек-лист ревью — §11.12, порядок PR — §17.
- Node.js 24 LTS (`nvm use`). Зависимости ставятся из корня (`npm install`), npm workspaces: `backend`, `frontend`.
- Перед коммитом из корня: `npm run check` (lint, типы, форматирование, тесты) и `npm run build`.
- Структура backend — §4.2 плана: `platform/` (инфраструктура), `access/` (доступ), `modules/<name>/` со слоями `api/ application/ domain/ infrastructure/` и публичным `index.ts`. Межмодульный импорт — только через `index.ts`; правила проверяет dependency-cruiser в `npm run lint`.
- Новый бизнес-модуль: `npm run gen:module -w backend -- <name>`.
- Тесты: unit — `src/**/*.spec.ts` (`npm test`); интеграционные и e2e — `backend/test/**` (`npm run test:e2e`, нужен Docker или `TEST_DATABASE_URL`). Данные — фабриками из `test/support/factories.ts`, приложение — `createTestApp()` (та же `configureApp`, что в production). Известный дефект оформляется как `it.failing` со ссылкой на находку аудита.
- Изменение значимой сущности пишется в `audit_log`: `AuditWriter.record()` с `diffChanges(before, after)` внутри `txHost.withTransaction()` или `@Transactional()`. Медленные операции (bcrypt, HTTP) — до транзакции.
- Seed только создаёт демо-данные и работает лишь в development и test. Учётные данные не хранятся в коде, в том числе во фронтенде.
- Система не развёрнута, реальных данных нет (§8 плана). До запуска старые поля, колонки и пути API удаляются сразу, без переходного периода, а экраны фронтенда правятся в том же PR (§9.2). Перед удалением без переноса миграция проверяет, что удаляемое пусто (предохранитель, §8.2). Если где-то появятся реальные данные, сначала остановиться и пересмотреть §8.
- Доступ (§6 плана): у каждого метода контроллера ровно одно правило — `@RequirePermission(P.X)`, `@Authenticated()` или `@Public()`; без правила маршрут закрыт. Новый маршрут или правило — строка в `EXPECTED_ACCESS` (`test/e2e/access.e2e-spec.ts`). Матрица ролей — `access/policy/role-grants.ts` и её тест. Роли с доступом к деньгам определяет `isPrivilegedRole()`; любое изменение ролей проверяет `canChangeRoles()` под блокировкой, по старому и новому набору. Записи ограничиваются в запросе через `scopeWhere()`; импорт — из `access/policy`.
- Учётные записи (§12.2 плана): любое изменение пароля, статуса или ролей сначала берёт `lockUser()` и только потом проверяет права и текущие данные. Сброс пароля и отключение отзывают сессии через `SessionService` в той же транзакции. Пароли создаёт система (`issueTemporaryPassword()`), новый пароль пользователя проверяет `findPasswordProblem()`. Гонки проверяются через `raceOnUserLock()`, сроки — через `MutableClock`; в одном процессе тестов одновременно только одно приложение.
- Миграция, которая меняет таблицу с рабочим экраном, обновляет тест миграций `backend/test/integration/migrations.int-spec.ts`.
- Миграция, добавляющая CHECK/EXCLUDE/триггер или внешний ключ, обновляет `backend/test/integration/expected-schema.ts`.
