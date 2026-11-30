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
- Миграция, добавляющая CHECK/EXCLUDE/триггер или внешний ключ, обновляет `backend/test/integration/expected-schema.ts`.
