# Qaitadan CRM — Frontend

React 19 + Vite. Разделы: справочники (услуги, пакеты, сотрудники), пользователи и журнал доступов. Какие из них видны, решают права из `/auth/me`.

## Запуск

```bash
# Из корня репозитория: зависимости обоих пакетов
npm install

# Backend на :3000 (см. корневой README), затем frontend на :5173
npm run dev -w frontend
```

Прокси `/api` → `http://localhost:3000` настроен в `vite.config.ts`. Вход — демо-пользователи из seed, пароли — `ADMIN_PASSWORD` и `DEMO_PASSWORD` из `backend/.env`.

## Команды

Из папки `frontend` (или из корня с `-w frontend`):

| Команда | Что делает |
|---|---|
| `npm run lint` | ESLint: `typescript-eslint` strict-type-checked, `react-hooks`, `jsx-a11y` |
| `npm run typecheck` | Проверяет, что типы API совпадают с `backend/openapi.json`, затем `tsc -b` |
| `npm test` | Vitest + Testing Library + MSW |
| `npm run api:generate` | Заново создаёт `src/shared/api/schema.d.ts` после `npm run openapi -w backend` |
| `npm run build` | Сборка в `dist/` |

Браузерный smoke (Playwright) запускается против всего стека: `infra/local/up.sh`, затем `infra/test/ui.test.sh`. Браузер берётся из закреплённого образа Playwright, поэтому ставить его на машину не нужно.

## Структура

```text
src/
├── app/            точка сборки: маршруты (ленивые), разделы и права на них, layout, стили
├── features/       экраны по фичам: запросы, схемы форм, компоненты
│   ├── auth/       вход, смена пароля, сессия и права (AuthContext)
│   ├── references/ направления, единицы работ, подписи значений; выбор направления
│   ├── catalog/    услуги и пакеты
│   ├── employees/  сотрудники, условия оплаты, учётная запись, обезличивание
│   ├── users/      учётные записи и роли
│   └── access-log/ журнал доступов
├── shared/
│   ├── api/        сгенерированные типы, клиент, сессия, ошибки, страницы списков
│   ├── lib/        деньги строками (decimal.ts), форматирование, правила полей форм
│   └── ui/         Modal, ConfirmDialog, ErrorBoundary, поля форм, Select, канбан
└── test/           настройка Vitest, сервер MSW, render с провайдерами
e2e/                Playwright smoke
```

Фича импортирует `shared/` и другие фичи; `shared/` фичи не импортирует.

## Правила

- **Типы API не пишутся руками.** Запросы — через `api` из `shared/api/client.ts`, типы — из `shared/api/schema` (например, `ServiceResponse`). Изменился backend — `npm run openapi -w backend` и `npm run api:generate`. Если забыть, упадут `typecheck` и e2e-тест документа.
- **Данные — через TanStack Query.** Ключ кэша — из `api.ts` фичи; после изменения — `invalidateQueries` по этому ключу. Списки со страницами — `usePagedQuery`, выпадающие списки — `fetchAll`.
- **Формы — react-hook-form + zod.** Схема и перевод значений формы в тело запроса — в `schema.ts` фичи. Поля — из `shared/ui/form.tsx`, ошибку сервера показывает `Form`.
- **Деньги, количество и объёмы — строками.** Считать — `shared/lib/decimal.ts`, показывать — `formatMoney`. `Number()` и `parseFloat` в фичах запрещает ESLint.
- **Ошибки.** Текст по коду — `errorMessage()`. К ошибке 5xx добавляется `requestId`: по нему ошибку находят в журнале сервера. Сторонних сервисов отчётов нет.
- **Подтверждение — `useConfirm()`**, а не `window.confirm()`. Окна — `Modal` на нативном `<dialog>`.
- **Права** только прячут недоступное (`can()`), проверяет их backend. Новый раздел — строка в `app/sections.ts` с правом.
- Учётные данные в коде не хранятся, в том числе в тестах: пароль для smoke берётся из `infra/local/env/seed.env`.
