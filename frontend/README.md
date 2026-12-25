# Qaitadan CRM — Frontend

React 19 + Vite. Каркас CRM из 11 разделов (frontend-ТЗ №1). Рабочие экраны — продажи, клиенты, услуги, пакеты, сотрудники, пользователи и журнал доступов, остальные разделы пока «в разработке». Какие разделы видны, решают права из `/auth/me`.

План и отчёт по ТЗ — [`docs/FE_TZ01_PLAN.md`](docs/FE_TZ01_PLAN.md) и [`docs/FE_TZ01_REPORT.md`](docs/FE_TZ01_REPORT.md), по ТЗ №3 — [`docs/FE_TZ03_PLAN.md`](docs/FE_TZ03_PLAN.md) и [`docs/FE_TZ03_REPORT.md`](docs/FE_TZ03_REPORT.md).

## Запуск

```bash
# Из корня репозитория: зависимости обоих пакетов
npm install

# Backend на :3000 (см. корневой README), затем frontend на :5173
npm run dev -w frontend
```

Прокси `/api` → `http://localhost:3000` настроен в `vite.config.ts`. Против стенда `infra/local/up.sh`: `API_TARGET=http://localhost:8080 npm run dev -w frontend`. Вход — демо-пользователи из seed, пароли — `ADMIN_PASSWORD` и `DEMO_PASSWORD` из `backend/.env`.

## Команды

Из папки `frontend` (или из корня с `-w frontend`):

| Команда | Что делает |
|---|---|
| `npm run lint` | ESLint: `typescript-eslint` strict-type-checked, `react-hooks`, `jsx-a11y` |
| `npm run typecheck` | Проверяет, что типы API совпадают с `backend/openapi.json`, затем `tsc -b` |
| `npm test` | Vitest + Testing Library + MSW |
| `npm run api:generate` | Заново создаёт `src/shared/api/schema.d.ts` после `npm run openapi -w backend` |
| `npm run build` | Сборка в `dist/` |

Проверки в браузере (Playwright) идут против всего стека: `infra/local/up.sh`, затем `infra/test/ui.test.sh`. Браузер берётся из закреплённого образа Playwright, поэтому ставить его на машину не нужно. Что они проверяют — в разделе «Проверки».

## Разделы и маршруты

Меню, маршруты и права на них описаны в одном месте — `SECTIONS` в `src/app/sections.ts`. Раздел виден, если есть хотя бы одно из его прав. Раздел с вкладками виден, если открыта хотя бы одна вкладка, а его адрес ведёт на первую открытую. Вкладки с одним `group` стоят в меню одним пунктом («Отчёты», «Зарплата», «Настройки» в «Финансах»): адрес и права у каждой свои, выбор внутри пункта рисует `GroupNav`.

| Раздел | Адрес | Права (любое из) | Экран |
|---|---|---|---|
| Главная | `/` | любое право | в разработке |
| Продажи | `/sales` | `deal.read` | воронка и таблица сделок, карточка сделки: `features/sales/SalesPage`; выбор направления |
| Клиенты | `/clients` | `client.minimal.read` | реестр и карточка клиента: `features/clients/ClientsPage` |
| Проекты | `/projects` | `project.read`, `project.scope.read` | в разработке, выбор направления |
| Задачи | `/tasks` | `task.read` | задачник: `features/tasks/TasksPage`; пресеты «Мои», «Поставленные мной», «Все», доска по статусам и список; постановка — `task.create`, объём — из свободного остатка позиции исполнителя; карточка `/tasks/:id` — `features/tasks/card/TaskCardPage`: сдача версий с длительностями и файлами, приёмка и возврат, правка, замена исполнителя, лента |
| Команда | `/team/employees` | `employees.read` | сотрудники: `features/employees/EmployeesTab`; карточка `/team/employees/:id` — `EmployeeCardPage`, вкладка в адресе: `?tab=norms`, `?tab=workload`, `?tab=payment`, `?tab=accruals` (по `accrual.read`: все или свои), `?tab=history` |
| | `/team/workload` | `workload.read` | загрузка команды: `features/workload/WorkloadTab`; активные проекты против норматива на дату; у сотрудника — вкладка `?tab=workload` (`EmployeeWorkloadTab`): план, принято, в работе, остаток и процент по каждой единице |
| Календарь | `/calendar` | `event.read` | в разработке |
| Документы | `/documents` | `contract.read`, `contract.scope.read` | реестр договоров, версии, файлы, согласование, подписание и запуск проекта; шаблоны — `document_templates.read` |
| Финансы | `/finance/accruals` | `accrual.read` | реестр начислений, расчётный месяц, детализация: `features/accruals/AccrualsPage`; расчёт — `accrual.calculate`, подтверждение и основание — `accrual.approve`, закрытие — `accrual.period.close`, корректировка — `accrual.adjust`, выгрузка CSV — `accrual.export`; поиск, направление и сравнение месяцев — с `accrual.read`; расчёт и история строки — только с `accrual.basis.read` |
| | `/finance/production-payroll` | `accrual.read` по всем записям | расчёт зарплаты Production за месяц: `features/production-payroll/ProductionPayrollPage`; расчёт, оклад за неполный месяц, оплата клиента и база комиссии — `accrual.calculate`, поправки — `accrual.adjust`, расшифровка — только с `accrual.basis.read`; месяц, версия, получатель и фильтры — в адресе |
| | `/finance/production-statements` | `accrual.read` по всем записям | ведомость зарплаты Production за месяц: `features/production-statements/ProductionStatementsPage`; формирование — `accrual.calculate`, отправка, возврат, утверждение и закрытие — четыре отдельных права, доступные действия присылает сервер; расшифровка, остатки и расхождения — с `accrual.basis.read`, поправки к утверждённой — `accrual.adjust`, Excel — `accrual.export`; месяц, версия и фильтры — в адресе |
| | `/finance/economics` | `project.finance.read` | план против расчётного факта по договорным периодам: `features/project-economics/ProjectEconomicsPage`; разбивка ФОТ и доли окладов — только с `accrual.basis.read` |
| | `/finance/consolidated-report` | `analytics.read` и `project.finance.read` или основания начислений | «Отчёты»: оба направления вместе; отчёты одного направления — `/finance/adwave-report`, `/finance/production-report` |
| | `/finance/calendar` | `finance.calendar.read` | производственный календарь: `features/work-calendar/WorkCalendarPage`; исключения и подтверждение месяцев — `finance.calendar.write` |
| | `/finance/settings` | `finance.parameters.read` | финансовый профиль агентства: `features/finance/FinanceSettingsPage`; черновики — `finance.parameters.write`, активация — `finance.parameters.activate` |
| Справочники | `/references/services` | `catalog.read` | услуги: `features/catalog/ServicesTab`; требуемые специализации, история цен на дату |
| | `/references/packages` | `catalog.read` | пакеты: `features/catalog/PackagesTab`; проверки состава, «Недоступен для выбора», история цен |
| | `/references/directions` | `references.read` | направления: `features/references/DirectionsTab`; правка и архив — `directions.manage`, новые не создаются |
| | `/references/work-units` | `references.read` | единицы работ: `features/references/WorkUnitsTab`; запись — `references.write` |
| | `/references/specializations` | `employees.read` | специализации: `features/references/SpecializationsTab`; запись — `references.write` |
| | `/references/rates` | `base_rates.read` | базовые ставки: `features/rates/RatesTab`; запись — `base_rates.write` |
| | `/references/norms` | `workload.read` | общие нормативы: `features/capacity/NormsTab`; запись — `references.write` |
| Настройки | `/settings/users` | `users.manage` | `features/users/UsersPage` |
| | `/settings/roles` | `roles.read` | `features/roles/RolesPage`: менять роли — `roles.manage` |
| | `/settings/access-log` | `access_log.read` | `features/access-log/AccessLogPage` |

Команда и Справочники тоже показывают выбор направления. Вне каркаса — `/login` и `/change-password`.

Что показать по адресу, решает `resolvePage()` (`src/app/resolvePage.ts`): страницу, переход на первую открытую вкладку, 403 (раздел или вкладка закрыты) или 404 (адреса нет). Вкладка с полем `detail` открывает карточку записи по адресу `<вкладка>/<id>`: id страница берёт из `useRecordId()`, заголовок с возвратом к списку и ответ на 404/403 — `RecordHeader` и `RecordState` из `shared/ui/RecordPage`. Меню, шапка и рабочая область решают это одинаково. Код страницы загружается, только когда её открыли (`lazy`).

**Новый раздел или вкладка** — строка в `SECTIONS`: адрес, название, иконка из `shared/ui/Icon.tsx`, права и страница. Без страницы показывается «Раздел в разработке». Тест `app/sections.test.ts` сверяет меню с профилями из `test/profiles.ts`, а `e2e/navigation.spec.ts` — с настоящим backend.

## Права в интерфейсе

- `useAuth()` (`features/auth/AuthContext.tsx`) даёт пользователя, его роли и права с областями: `can(permission)` и `scopesOf(permission)`. Действия прячутся по правам, а не по названию роли. Проверяет права всё равно backend.
- `useAllows()` из `app/sections.ts` проверяет «любое из прав» для меню и маршрутов.
- Если API ответил 403, права перечитываются (`/auth/me`), и меню сразу обновляется без повторного входа. При выходе кэш запросов очищается, а следующий вход начинается с Главной.

## Где подключается API

| Что | Где |
|---|---|
| Типы путей, параметров и ответов | `src/shared/api/schema.d.ts` — создаёт `npm run api:generate` из `backend/openapi.json` |
| Клиент | `api` из `src/shared/api/client.ts` (openapi-fetch). Ответ с ошибкой становится `ApiError`, `unwrap()` достаёт `data` из конверта |
| Сессия | `src/shared/api/session.ts`: access-токен в памяти, refresh — в httpOnly cookie. На 401 — одно обновление токена для всех запросов вкладки, затем вход. На 403 — перечитать права |
| Запросы фич | `api.ts` фичи (`features/*/api.ts`): функции запросов и ключи кэша TanStack Query. Журнал доступов запрашивает API прямо из своей страницы |
| Справочники для форм и меток | `features/references/ReferencesContext.tsx`: направления, единицы работ, подписи значений. Загружаются один раз после входа |
| Списки | `usePagedQuery()` — страницы с «Показать ещё», `fetchAll()` — все записи для выпадающих списков (`shared/api/page.ts`) |
| Ошибки | `errorMessage()` в `shared/api/errors.ts`: текст по коду и `requestId` у ошибок 5xx |

В режиме разработки Vite проксирует `/api` на `http://localhost:3000`, в стеке — Caddy образа `web` (`infra/web/Caddyfile`).

## Общие компоненты

Цвета, шрифты, отступы, размеры и слои — CSS-переменные в `src/app/styles/tokens.css`. Стили компонентов — в `components.css`, каркаса — в `app.css`. Правила визуальной системы (цвет только для смысла, один шрифт, метка направления, без градиентов и полос сбоку) — [`DESIGN.md`](../DESIGN.md), аудит, с которого начался редизайн, — [`docs/DESIGN_AUDIT.md`](docs/DESIGN_AUDIT.md).

| Компонент | Файл | Назначение |
|---|---|---|
| `Button`, `IconButton` | `shared/ui/Button.tsx` | Основная, вторичная, опасная и ghost; размеры, `disabled` и `loading` |
| `Icon` | `shared/ui/Icon.tsx` | Иконки меню и действий (свои SVG) |
| `PageHeader` | `shared/ui/PageHeader.tsx` | Заголовок вкладки, описание, место для действий |
| `FilterBar`, `SearchField` | `shared/ui/FilterBar.tsx` | Поиск, фильтры и «Сбросить» |
| `Select`, `StatusSelect` | `shared/ui/Select.tsx`, `StatusSelect.tsx` | Выбор из списка (listbox), фильтр «Активные / Архив / Все» |
| `DataTable`, `RowActions` | `shared/ui/DataTable.tsx` | Таблица: колонки, сортировка, действия строки (до двух — кнопками, больше — первое и меню «⋯»), пустое состояние; на узком экране строка становится карточкой |
| `ActionMenu` | `shared/ui/ActionMenu.tsx` | Меню действий «⋯»: поверх страницы, стрелки и Escape |
| `LoadMore` | `shared/ui/LoadMore.tsx` | «Показать ещё» под списком |
| `EntityCard`, `CardRow`, `CardDates` | `shared/ui/EntityCard.tsx`, `CardDates.tsx` | Карточка записи: заголовок, данные, срок действия, действия |
| `KanbanBoard` | `shared/ui/KanbanBoard.tsx` | Колонки по статусам с перетаскиванием |
| `StatusBadge`, `DirectionTag`, `EmptyState` | `shared/ui/Feedback.tsx` | Метки статуса и направления, пустое состояние |
| `MemberBadge`, `MemberAvatar`, `MemberStack` | `shared/ui/MemberBadge.tsx` | Сотрудник с аватаром и ролью |
| `Loading`, `ErrorBanner` | `shared/ui/QueryState.tsx` | Загрузка и ошибка запроса |
| `ErrorBoundary` | `shared/ui/ErrorBoundary.tsx` | Сбой экрана не роняет всё приложение |
| `Modal` | `shared/ui/Modal.tsx` | Окно на нативном `<dialog>`: фокус внутри, Escape |
| `ConfirmProvider`, `useConfirm()` | `shared/ui/ConfirmDialog.tsx` | Подтверждение действия |
| `ToastProvider`, `useToast()` | `shared/ui/Toast.tsx` | Уведомления об успехе (`aria-live`) |
| `Form`, `TextField`, `DecimalField`, `DateField`, `SelectField`, `CheckboxField`, … | `shared/ui/form.tsx` | Поля react-hook-form: подпись, обязательность, ошибка |

Каркас — в `src/app`: `AppLayout` (шапка, рабочая область), `Sidebar` (меню, сворачивание до иконок), `ProfileMenu` (профиль и выход), `StatusPages` («Раздел в разработке», 403, 404). Метки направления с цветом из справочника — `DirectionLabel` и `DirectionSwitcher` в `features/references`.

## Структура

```text
src/
├── app/            точка сборки: разделы и права на них (sections.ts), каркас, страницы 403 и 404, стили
├── features/       экраны по фичам: запросы, схемы форм, компоненты
│   ├── auth/       вход, смена пароля, сессия и права (AuthContext)
│   ├── references/ направления, единицы работ, подписи значений; выбор направления
│   ├── catalog/    услуги и пакеты
│   ├── employees/  сотрудники, учётная запись, обезличивание
│   ├── compensation/  условия оплаты сотрудника (вкладка «Оплата»)
│   ├── accruals/   начисления: реестр, расчётный месяц, детализация, вкладка сотрудника
│   ├── production-payroll/  зарплата Production: месяц, реестр, расшифровка, поправки и комиссия
│   ├── production-statements/  ведомости Production: согласование, остатки, расхождения; строки — из production-payroll
│   ├── project-economics/  план против расчётного факта по договорным периодам
│   ├── work-calendar/  производственный календарь
│   ├── users/      учётные записи и выдача ролей
│   ├── roles/      роли: права по разделам каталога, направления, «Что изменится», архив
│   └── access-log/ журнал доступов
├── shared/
│   ├── api/        сгенерированные типы, клиент, сессия, ошибки, страницы списков
│   ├── lib/        деньги строками (decimal.ts), форматирование, правила полей форм
│   └── ui/         общие компоненты (см. выше)
└── test/           настройка Vitest, сервер MSW, render с провайдерами, профили ролей
e2e/                проверки в браузере (Playwright)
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
- **Страница не расширяет окно.** Широкая таблица прокручивается внутри своей панели. Абсолютно позиционированное внутри панели с прокруткой (например, `.visually-hidden`) требует `position: relative` у панели, иначе выходит за её край. Это ловит `e2e/viewports.spec.ts`.
- Учётные данные в коде не хранятся, в том числе в тестах: пароли для Playwright берутся из `infra/local/env/seed.env`.

## Проверки

**Vitest** (`npm test`): компоненты `shared/ui` (состояния, доступность, фокус), меню для профилей опер. директора, администратора, РОП и тимлида, 403 и 404, «Назад» и «Вперёд», обновление прав после 403, формы и страницы фич. Сеть подменяет MSW.

**Playwright** (`infra/test/ui.test.sh`) — в настоящем браузере против стека из `infra/local/up.sh`, с учётками seed:

| Файл | Что проверяет |
|---|---|
| `e2e/navigation.spec.ts` | Опер. директор открывает все 11 разделов и их вкладки. Обновление страницы, «Назад» и «Вперёд», 404. Фильтр Qaitadan, Adwave и «Все направления» на демо-каталоге, метки направлений. Администратор, РОП и тимлид Adwave видят только свои разделы и действия, прямая ссылка в закрытый раздел даёт 403 |
| `e2e/viewports.spec.ts` | Ширины 1024, 1280 и 1440 px: нет горизонтальной прокрутки страницы, меню, шапка и рабочая область не наезжают друг на друга, пункты меню видны. Справочники ТЗ №3, финансовые настройки, вкладки «Нормативы» и «Оплата» карточки сотрудника. Панель профиля и свёрнутое меню |
| `e2e/finance.spec.ts` | Финансы, только чтение: опер. директор — начисления, предпросмотр расчёта без записи, экономика проектов, демо-календарь 2026; РОП — свои начисления без экономики проектов |
| `e2e/tz03.spec.ts` | ТЗ №3, только чтение: справочники, карточка сотрудника и финансовый профиль у опер. директора; черновики у CEO; РОП без чужой оплаты, ставок и финансов; тимлид — нормативы своей команды |
| `e2e/smoke.spec.ts` | Вход, создание и архив услуги, обновление сессии, выход |

Каждый сценарий падает при ошибке в консоли браузера. Снимки экрана сохраняются в `test-results/screens/`, в CI — артефакт `ui-screens`.
