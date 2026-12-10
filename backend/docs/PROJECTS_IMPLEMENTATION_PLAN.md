# План и архитектура: проекты, команды и стратсессии

Задача Developer 1 (backend и frontend) по документу ПМ `Qaitadan_CRM_Developer_1_Projects_TZ.docx` от 08.12.2026. Ниже он называется «ТЗ проектов», ссылки вида «ТЗ §5» ведут в него. План составлен 10.12.2026 по `main` на `b9ddc8a`. Решения описаны в [ADR-27](adr/0027-project-launch-and-lifecycle.md), его статус — «предложено».

**Статус — план согласован, реализация идёт.** ПМ ответил на все вопросы [§10](#10-вопросы-к-пм) 10.12.2026: приняты варианты по умолчанию.

## Оглавление

0. [Коротко](#0-коротко)
1. [Исходное состояние: что уже есть](#1-исходное-состояние-что-уже-есть)
2. [Архитектурные решения](#2-архитектурные-решения)
3. [Модель данных и миграции](#3-модель-данных-и-миграции)
4. [Контракт API](#4-контракт-api)
5. [Интеграционный контракт с Developer 2](#5-интеграционный-контракт-с-developer-2)
6. [Доступ](#6-доступ)
7. [Frontend](#7-frontend)
8. [Тестирование и приёмка](#8-тестирование-и-приёмка)
9. [План PR, оценки и риски](#9-план-pr-оценки-и-риски)
10. [Вопросы к ПМ](#10-вопросы-к-пм)

---

## 0. Коротко

- **Backend модуля проектов уже готов на 70–80%** (ТЗ №1 PR-5 и PR-6, ADR-23). В нём есть проект из сделки с `UNIQUE(deal_id)`, периоды с `EXCLUDE`, снимки объёмов из версии договора, предподбор на сделке, назначения `[from,to)` с заменой и историей, распределение объёма с проверкой лимита, передача Adwave тимлидам, события стратсессии с согласованием и ссылки на чат. Тексты ТЗ проектов прямо требуют «использовать текущие API и сущности», поэтому план **дополняет модуль, а не пишет его заново**.
- **Главные пробелы backend.** Запуск по подписанию договора сейчас выполняется вручную кнопкой опер. директора. Предподбор автоматически становится подтверждённым составом, что противоречит ТЗ §4.2. Статусы не совпадают с жизненным циклом из ТЗ. Нет единственного системного пункта стратсессии, а на один проект можно создать сколько угодно событий. Нет событий на целый день, комментария и истории оценки сложности, журнала проекта, условий оплаты в назначении и списка доступных специалистов.
- **Frontend раздела «Проекты» и «Календаря» нет:** в меню они помечены «в разработке». Это самый большой объём работ.
- **Ключевые решения:**
  - запуск по сигналу подписания проходит через порт Documents после фиксации транзакции, повтор безопасен;
  - сделки, которые «ожидают запуска», вычисляются из данных и не хранятся в отдельной очереди;
  - предподбор превращается в кандидатов, состав явно подтверждает опер. директор;
  - стратсессия хранится в таблице `project_strategy_sessions` с ключом `project_id` и указателем на одно событие.
- **Риск по сроку.** Целевой срок ТЗ — 11.12.2026, это завтра. Полный объём оценивается примерно в 12 дней разработчика ([§9](#9-план-pr-оценки-и-риски)). Предлагается зафиксировать в Trello реалистичный срок по P0 и P1 и сразу согласовать интеграционный контракт с Developer 2: это единственная внешняя блокирующая зависимость.

## 1. Исходное состояние: что уже есть

Обозначения: ✅ есть и подходит, 🟡 есть, нужна доработка, ❌ нет.

| Требование ТЗ | Состояние | Где сейчас | Что сделать | Приоритет |
|---|---|---|---|---|
| Проект: клиент, сделка, договор, направление, ответственный, сложность, даты (§4.1) | ✅ | `projects`, составной FK `(deal_id, direction_id, client_id)` | Ничего: направление уже наследуется и не меняется | P0 |
| Один проект на сделку, атомарное создание периода и объёмов (§10) | ✅ | `uq_projects_deal_id`, `CreateProjectUseCase` в одной транзакции | Добавить идемпотентный ответ вместо `409` | P0 |
| Создание проекта по подписанию договора (§3) | 🟡 | `POST /deals/:id/project` — ручная кнопка опер. директора | Сигнал из Documents, проверка готовности данных, повтор, список «ожидают запуска» ([D1](#d1-запуск-проекта-по-подписанию-договора)) | P0 |
| Подбор на этапе 1.8 без активного проекта и доступа (§3) | ✅ | `preliminary-team.controller.ts`, `AssignmentStage.PRELIMINARY` | Добавить список сделок, ожидающих подбора, для экрана в разделе «Проекты» | P0 |
| Предварительные назначения не становятся активными без подтверждения (§4.2) | ❌ | `AssignmentConversion.convert()` сразу создаёт `CONFIRMED` | Кандидаты и явное «Утвердить состав» ([D3](#d3-состав-команды-кандидаты-и-утверждение)) | P0 |
| Adwave: передача тимлидам, тимлид берёт проект и назначает таргетолога (§4) | ✅ | `POST /projects/:id/handover`, `target-assignments`, ответственный — тимлид | Защитить от гонки двух тимлидов, добавить e2e на «чужую» область | P0 |
| Внешний партнёр без аккаунта (§5) | ✅ | `Employee.category = FREELANCER`, аккаунт необязателен | Покрыть сценарий e2e-тестом | P0 |
| Замена с закрытием прежнего назначения, причиной и автором (§5) | 🟡 | `replace`, `replaced_by_assignment_id`, триггер истории | Обязательная причина замены — `end_comment` | P0 |
| Ссылка на версию условий оплаты и ручная ставка (§4.1, §5) | ❌ | `payment_terms.assignment_id` — только индивидуальные условия | `project_assignments.payment_term_id` и ручная ставка по праву ([D5](#d5-условия-оплаты-в-назначении)) | P0 |
| Доступные специалисты, их назначения и нормативы (§4.2) | 🟡 | `ApplicableCapacityNorm`, фильтры сотрудников | `GET /projects/:id/candidates` ([D3](#d3-состав-команды-кандидаты-и-утверждение)) | P0 |
| Плановые объёмы: лимит договорного объёма, без смешения единиц, остаток (§5) | 🟡 | `scope-allocation.ts`, максимум одновременных назначений | Отдавать `allocatedVolume`, `unallocatedVolume` и `distributionAvailable` | P0 |
| Сложность «не определена / низкая / средняя / высокая» с комментарием и историей (§4.2) | 🟡 | Справочник `project_complexity_levels`, 5 уровней на направление | Комментарий, автор, дата, история в журнале, шкала из 3 уровней ([D7](#d7-сложность)) | P0 |
| Статусы «Формирование команды → Подготовка → В работе → Завершён» (§7) | 🟡 | `LAUNCH, ACTIVE, ON_HOLD, COMPLETED, TERMINATED` | Переименование, `PREPARATION`, условия переходов ([D2](#d2-жизненный-цикл-проекта)) | P0 |
| История проекта: дата, автор, действие, было/стало (§10) | 🟡 | `audit_log` пишется, чтения для проекта нет | `GET /projects/:id/history` по образцу `DealChanges` ([D11](#d11-журнал-проекта)) | P0 |
| Реестр: фильтр по ответственному, участники, дата пролонгации, сумма по праву (§8) | 🟡 | `GET /projects` фильтрует по `q`, направлению и статусу | Фильтр `responsibleUserId`, сводка команды, `prolongationDueOn`, `contractAmountKzt` | P0 |
| Единственный системный пункт «Назначить дату стратсессии» (§6) | ❌ | `TaskType.STRATEGY_SESSION` есть, автоматического создания нет | `project_strategy_sessions` ([D8](#d8-стратсессия)) | P1 |
| Одно событие стратсессии, перенос без дублей (§6, §11) | ❌ | `POST /events` создаёт новое событие при каждом вызове | Указатель `event_id UNIQUE` и `409 STRATEGY_SESSION_EXISTS` | P1 |
| Событие на целый день (§6) | ❌ | `starts_at/ends_at timestamptz` | `events.all_day` и CHECK ([D9](#d9-календарь-и-события-на-целый-день)) | P1 |
| Календарь участников (§6, §8) | 🟡 | `GET /events` с областью `PARTICIPANT` | Фильтр `participant=me`, экран календаря | P1 |
| Чат проекта: точка интеграции без имитации (§7) | ✅ | `communication_channels`, `PUT /projects/:id/communication-channels/:provider` | Показать ссылку в карточке или «Чат не подключён» | P0 |
| Frontend: реестр, карточка, команда, объёмы, стратсессия, история, календарь (§8) | ❌ | В `SECTIONS` раздел есть, страницы нет | `features/projects`, `features/calendar` ([§7](#7-frontend)) | P0 и P1 |

Вне задачи, по ТЗ §12: продажи, калькулятор, КП, договоры, общий задачник, фактическая загрузка, начисления, пролонгация и аналитика. Пролонгация в модуле уже есть, её не трогаем.

## 2. Архитектурные решения

Каждое решение соблюдает правила проекта: модульный монолит (ADR-1, ADR-11), инварианты в БД (ADR-3), указатели вместо частичных индексов (ADR-5), версии строк (ADR-6), область записей в запросе (ADR-8) и настраиваемые роли (ADR-26).

### D1. Запуск проекта по подписанию договора

**Решение.** Documents после фиксации транзакции подписания **основного** договора вызывает порт `ContractSignedHook`. Порт объявлен и экспортирован в `modules/documents/index.ts`. Projects подписывается на него в `onModuleInit` и запускает `LaunchProjectUseCase` в отдельной транзакции. Обратной зависимости Documents → Projects нет, правило dependency-cruiser сохраняется.

```mermaid
sequenceDiagram
  participant A as Бухгалтер
  participant D as Documents (Dev 2)
  participant P as Projects (Dev 1)
  participant DB as PostgreSQL
  A->>D: POST /contracts/:id/sign
  D->>DB: tx: договор SIGNED, сделка WON / CONTRACT_SIGNED, аудит
  DB-->>D: commit
  D->>P: ContractSignedHook.mainContractSigned({dealId, contractId, versionId, signedById})
  P->>DB: tx: claimVersion(сделка) → проверка готовности → проект, период, объёмы, кандидаты, пункт стратсессии*, аудит
  alt данные полны
    DB-->>P: commit
    P-->>D: {status: CREATED | EXISTS, projectId}
  else не хватает данных
    P-->>D: {status: BLOCKED, problems: [...]}
  end
  D-->>A: 200 договор + projectLaunch
```

\* Пункт стратсессии появляется после назначения ответственного ([D8](#d8-стратсессия)), а не при запуске.

**Идемпотентность.** Её даёт `UNIQUE(deal_id)` и порядок блокировок ADR-23: сначала сделка, потом проект. Повторный сигнал, повторная кнопка или две реплики backend под нагрузкой вернут `EXISTS` с тем же `projectId`. Повтор не меняет период, объёмы и согласованные условия: снимки остаются неизменными по ADR-23.

**Неполные данные.** Подписание — факт бухгалтерии, и откатывать его из-за проектных данных неверно. Поэтому:

- договор остаётся подписанным, ответ подписания содержит `projectLaunch: { status: 'BLOCKED', problems: [{ code, field }] }`;
- **«Ожидают запуска» — это запрос, а не очередь.** Список строится из сделок `WON` с подписанным основным договором и без проекта. Для каждой строки проблемы вычисляет та же функция `assessLaunchReadiness()`, что и при запуске. Состояние нельзя потерять даже при падении процесса между фиксацией и вызовом порта, поэтому outbox и worker (ADR-17) для этого сценария не нужны;
- после исправления данных у Developer 2 опер. директор нажимает «Повторить запуск». Это тот же `POST /deals/:id/project`, он тоже идемпотентен.

**Проверка готовности** (`domain/launch-readiness.ts`, чистая функция с unit-тестами). Фиктивные значения не подставляются ни в каком случае.

| Проблема | Код | Откуда берётся значение |
|---|---|---|
| Сделка не `WON` или договор не `SIGNED` | `PROJECT_SIGNED_CONTRACT_REQUIRED` (уже есть) | Сделка, договор |
| Нет даты начала периода | `PROJECT_LAUNCH_START_MISSING` | `contract.startsOn`, иначе `signedOn` ([В1](#10-вопросы-к-пм)) |
| Нет конца периода: ни длительности, ни даты | `PROJECT_PERIOD_REQUIRED` (уже есть) | `period_length/period_unit` или `endsOn` версии |
| В согласованной версии нет позиций | `PROJECT_LAUNCH_SCOPE_EMPTY` | `contract_items` текущей версии |
| У позиции с объёмом нет единицы работ | `PROJECT_LAUNCH_UNIT_MISSING` с `itemId` | `contract_items.work_unit_id` |

**Уточнения реализации (PRJ-2).**

- Единица работ обязательна только для позиции с объёмом: позицию без объёма не распределяют, и требовать для неё единицу — значит блокировать законные договоры. API договоров уже не принимает объём без единицы, проверка остаётся защитой.
- Согласованная версия договора заблокирована триггером `trg_contract_versions_locked`, поэтому недостающий срок или дату начала опер. директор указывает в ручном повторе (`startsOn`, `endsOn` в `POST /deals/:id/project`). Эти значения учитывает та же `assessLaunchReadiness()`.
- Ручной повтор, если проект уже есть, отвечает `409 PROJECT_ALREADY_EXISTS_FOR_DEAL`, а не `EXISTS`: так кнопка явно сообщает, что проект уже запущен. Сигнал подписания возвращает `EXISTS` с `projectId`.
- Ручной повтор отвечает `422 PROJECT_LAUNCH_BLOCKED` со списком в `details.problems`.
- Сигнал запуска действует с правами `project.create` и `contract.read` только в пределах этой сделки (`launchAccess()`). Бухгалтер вручную проект запустить не может.
- «Ожидают запуска» — `GET /project-launches` (`project.create`, постранично).

Ошибки возвращаются как `DomainError` с `details.problems` (поддержка есть в `platform/errors/domain-error.ts`).

**Что переносится в проект:** `client_id`, `deal_id`, `contract_id`, `direction_id` из сделки, `contract_version_id` в первый период, даты, позиции работ в виде снимков `project_scope_items` и согласованная сумма. Сумма не копируется в проект: её читают из версии договора периода под правом `project.finance.read`, чтобы у неё оставался один источник.

**Автор и права.** Сигнал — доверенный путь кода, поэтому бухгалтеру `project.create` не нужен. В аудите автором записывается подписавший, а в `context` — `{ trigger: 'CONTRACT_SIGNED' }`. Ручной повтор требует `project.create`.

**Рабочая среда.** Ручного обхода подписания нет: `assertProjectSource()` остаётся единственной точкой входа. Тесты используют фабрики подписанного договора из `test/support/contracts.ts`, demo-seed работает только в development и test.

**Альтернативы.**

- Вызов в той же транзакции, что и подписание: ошибка проектных данных откатила бы подпись.
- Оркестрация подписания из Projects, как сделано для возврата сделки в ADR-23: маршрут подписания перешёл бы от Developer 2 к Developer 1, граница владения размылась бы.
- Outbox и pg-boss: правильно для внешних побочных эффектов, но здесь состояние выводится из данных, а worker ещё не развёрнут. Вернёмся к этому варианту, когда появятся асинхронные сценарии (ADR-17).

### D2. Жизненный цикл проекта

Существующий enum адаптируется, как требует ТЗ §7: «существующие статусы адаптировать».

| Код | Подпись | Когда |
|---|---|---|
| `TEAM_FORMING` (бывший `LAUNCH`) | Формирование команды | Сразу после запуска |
| `PREPARATION` (новый) | Подготовка | Только Qaitadan: ответственный назначен, состав утверждён, идёт стратсессия |
| `ACTIVE` | В работе | Операционная работа |
| `ON_HOLD` | Приостановлен | Сохраняется |
| `COMPLETED` | Завершён | Только вручную, автоматического закрытия по дате нет |
| `TERMINATED` | Расторгнут | Сохраняется |

```mermaid
stateDiagram-v2
  [*] --> TEAM_FORMING: запуск по подписанию
  TEAM_FORMING --> PREPARATION: Qaitadan, есть ответственный и утверждённый состав
  TEAM_FORMING --> ACTIVE: Adwave, есть ответственный-тимлид и утверждённый состав
  PREPARATION --> ACTIVE: стратсессия HELD
  ACTIVE --> ON_HOLD
  ON_HOLD --> ACTIVE
  ACTIVE --> COMPLETED
  ON_HOLD --> COMPLETED
  TEAM_FORMING --> TERMINATED
  PREPARATION --> TERMINATED
  ACTIVE --> TERMINATED
  ON_HOLD --> TERMINATED
```

- Условия переходов проверяет `assertStatusChange(before, after, facts)` в `domain/project-policy.ts`. Это чистая функция, `facts` содержит `{ requiresStrategySession, hasResponsible, teamConfirmedAt, strategySessionStatus }`. Ветвлений по коду направления нет: правило читается из `directions.requires_strategy_session` (CLAUDE.md, правила направления).
- Переход в `PREPARATION` у Qaitadan выполняется **автоматически** в той же транзакции, где выполнено последнее условие (утверждение состава или назначение ответственного). Переход в `ACTIVE` после `HELD` — **ручной**: проведённая встреча ещё не означает старт работы, а ТЗ говорит о «запуске операционной работы», а не о событии. Подтверждено ПМ ([В4](#10-вопросы-к-пм)).
- Переименование значения enum (`ALTER TYPE … RENAME VALUE`) сохраняет строки: реальных данных нет (§8 плана ТЗ №1), а старые demo-проекты остаются.

### D3. Состав команды: кандидаты и утверждение

**Сейчас.** `AssignmentConversion.convert()` при создании проекта сразу превращает каждый предподбор в `CONFIRMED`, а это запрещает ТЗ §4.2.

**Станет.**

1. При запуске предподбор сделки **остаётся** `PRELIMINARY` и показывается на вкладке «Команда» как «Кандидаты из подбора». Доступа к проекту он не даёт: `project-membership.ts` учитывает только `CONFIRMED`, это поведение уже есть и закрепляется тестом.
2. `POST /projects/:id/team/confirm` (`project.team.write`, требует `version` проекта) принимает `{ accept: [preliminaryId], reject: [preliminaryId], version }`. В одной транзакции:
   - принятые кандидаты превращаются в `CONFIRMED` с `source_assignment_id`, источник закрывается как `CONVERTED`;
   - отклонённые закрываются как `REMOVED`;
   - в проект записываются `team_confirmed_at` и `team_confirmed_by_id`;
   - выполняется авто-переход D2.

   Пока остаются кандидаты без решения, ответ — `422 PROJECT_TEAM_UNDECIDED`.
3. Повторное утверждение после замены не нужно: замену подтверждает сам факт действия опер. директора. `team_confirmed_at` фиксирует первое утверждение, дальнейшие изменения видны в журнале.
4. **Доступные специалисты** — `GET /projects/:id/candidates?projectRoleId=` (`project.team.write`) и `GET /projects/:id/target-candidates` для тимлида (`project.target.assign`): у метода контроллера ровно одно правило. Ответ: активные сотрудники и внешние партнёры направления проекта со специализацией роли, их текущие действующие назначения (число и названия проектов в области читателя) и применимый норматив из `ApplicableCapacityNorm` под правом `workload.read`, иначе поле не возвращается. Норматив — только ориентир: превышение не блокирует назначение, интерфейс показывает предупреждение. Фактической загрузки и автоматического подбора нет.
5. Проверки при назначении уже есть и сохраняются: активная карточка (`ASSIGNMENT_EMPLOYEE_INVALID`), специализация роли, направление сотрудника, пересечения (`ASSIGNMENT_OVERLAP`).

**Замена.** Сейчас она закрывает прежнее назначение (`REPLACED`, `valid_to`) и создаёт новое со ссылкой `replaced_by_assignment_id`. Добавляется обязательная причина — колонка `end_comment varchar(1000)` с CHECK «для `REPLACED` и `REMOVED` не пусто». Автор уже хранится в `assigned_by_id` и `audit_log`.

### D4. Распределение Adwave

Механика уже работает: `handover` → тимлид через `target-assignments` назначает своего таргетолога и становится ответственным, если его ещё нет. Доработки:

- **Гонка двух тимлидов.** `claimVersion()` проекта уже выполняется первой операцией, второй получит `409 CONCURRENT_MODIFICATION`. Нужен e2e-тест через `raceOnUserLock()`-подобный хелпер. Отдельная ошибка `PROJECT_ALREADY_CLAIMED` (`409`) сообщает, что проект уже взял другой тимлид.
- **Видимость.** Тимлид видит только переданные проекты (`project.distribution.read`) и свои, назначать может только таргетолога своей команды (`assertTeamLeadTarget`). e2e закрепляет, что прямой ID чужого проекта даёт `404`, и это не утечка существования записи.

### D5. Условия оплаты в назначении

- Колонка `project_assignments.payment_term_id uuid NULL` с **составным FK** `(payment_term_id, employee_id) → payment_terms(id, employee_id)`. Уникальность `uq_payment_terms_id_employee` уже есть, поэтому условия другого сотрудника подставить нельзя.
- При назначении сервис закрепляет действующие на `valid_from` базовые условия сотрудника из `PaymentTermsService` по специализации и направлению. Если их нет, остаётся `NULL`. Последующие версии справочника закреплённое значение не меняют (ТЗ §5).
- **Ручная ставка по проекту** (например, сайтолога) — `PUT /project-assignments/:id/payment-term`. Используется существующий механизм индивидуальных условий: строка `payment_terms` с `assignment_id`, схема `MANUAL`, сумма может отсутствовать. Право — уже существующее `compensation.write` (решение №3 ТЗ №3: индивидуальные условия меняет опер. директор), новое разрешение не нужно. Основание обязательно, как во всех финансовых изменениях.
- **Чтение.** Поле `rate` попадает в ответ только при `compensation.read` в области этой записи (`access.allows()` для каждой строки). Без права поля нет ни в ответе, ни в журнале, ни в кэше клиента. Если ставка не задана, возвращается `rate: null` и `rateStatus: 'NOT_AGREED'`. Интерфейс показывает «Не согласована» и никогда не считает её нулём. Начисления не рассчитываются.

### D6. Плановые объёмы

Всё основное уже есть: снимки позиций `project_scope_items` неизменяемы, распределение `project_scope_item_assignments` связывает позицию с подтверждённым назначением того же проекта, лимит проверяется по максимуму одновременно действующих назначений, поэтому замена не удваивает объём. Доработки:

- В ответ `GET /projects/:id/scope-items` добавляются `allocatedVolume` и `unallocatedVolume` (строки Decimal), а нераспределённый остаток выводится отдельно, как требует ТЗ §5.
- Единица распределения — всегда единица позиции: в DTO распределения её нет, поэтому смешать единицы нельзя по построению. Тест это закрепляет.
- **Факт выполнения.** API продолжает отдавать `completedVolume` из приёмок, потому что задачи уже есть. Frontend в MVP колонку факта **не показывает**, чтобы не выводить фиктивные нули (ТЗ §8). Подключение факта — отдельная задача.
- Договорный объём не меняется заменой специалиста: при замене распределение переносится на новое назначение в той же транзакции `replace` (проверить текущее поведение и закрепить тестом).

### D7. Сложность

- Используется **существующий справочник** `project_complexity_levels` — не параллельный enum (ТЗ §10, «не создавать параллельные справочники»). Шкала ТЗ: низкая, средняя, высокая. Миграция приводит уровни каждого направления к трём: `1 — Низкая`, `2 — Средняя`, `3 — Высокая`. Предохранитель §8.2 проверяет, что на уровни 4–5 никто не ссылается. Шкала подтверждена ПМ ([В3](#10-вопросы-к-пм)).
- «Не определена» — это `complexity_level_id IS NULL`, а не отдельная строка.
- Новые колонки `projects`: `complexity_comment varchar(2000)`, `complexity_assessed_at timestamptz`, `complexity_assessed_by_id uuid FK users`. CHECK: `assessed_at` и `assessed_by` заданы одновременно и только вместе с уровнем.
- Отдельный маршрут `PUT /projects/:id/complexity` (`project.write`, `version`). Оценку можно менять в любой момент, в том числе после стратсессии. История хранится в журнале проекта (`AuditWriter.recordChange`).

### D8. Стратсессия

**Модель.** Таблица `project_strategy_sessions` хранит единственный системный пункт проекта:

| Колонка | Тип | Правило |
|---|---|---|
| `project_id` | uuid PK, FK `projects` | Один пункт на проект по построению |
| `status` | `StrategySessionStatus`: `REQUIRED`, `SCHEDULED`, `HELD` | «Требуется назначение / назначена / проведена» |
| `owner_user_id` | uuid FK `users` | Ответственный за организацию — ответственный проекта, то есть опер. маркетолог |
| `event_id` | uuid NULL, UNIQUE, FK `(event_id, project_id)` → `events(id, project_id)` | Одно событие, перенос меняет это же событие. Нужен `uq_events_id_project` |
| `task_id` | uuid NULL, UNIQUE, FK `tasks` | Задел на перенос в общий задачник без дублей |
| `held_at`, `held_by_id` | | Заданы только при `HELD` (CHECK) |
| `version`, `created_at`, `updated_at` | | ADR-6 |

CHECK: `status = 'REQUIRED'` ⇔ `event_id IS NULL`, а `HELD` требует `held_at`. Указатель вместо частичного индекса соответствует ADR-5.

**Где живёт.** Таблица принадлежит **Projects**, потому что это пункт проекта и условие перехода D2. События остаются в **Work**. Направление зависимостей не меняется: Work уже зависит от Projects через `ProjectWorkFacade`, и фасад получает три метода, требующих открытой транзакции:

- `strategySession(projectId)`;
- `attachStrategyEvent(projectId, eventId)` — `REQUIRED → SCHEDULED`;
- `markStrategyHeld(projectId, actor)` — `SCHEDULED → HELD`, автор и время.

**Поток.**

```mermaid
sequenceDiagram
  participant OD as Опер. директор
  participant M as Опер. маркетолог
  participant CEO as CEO
  participant P as Projects
  participant W as Work (events)
  OD->>P: PATCH /projects/:id {responsibleUserId}
  P->>P: tx: если requires_strategy_session — INSERT пункт REQUIRED (ON CONFLICT DO NOTHING)
  M->>W: POST /events {projectId, startsAt, endsAt|allDay, participants:[CEO, M]}
  W->>P: tx: attachStrategyEvent → SCHEDULED (409, если событие уже есть)
  CEO->>W: POST /events/:id/approve
  M->>W: PATCH /events/:id (перенос) → то же событие, согласование сбрасывается
  M->>W: POST /events/:id/complete
  W->>P: tx: markStrategyHeld → HELD
  OD->>P: POST /projects/:id/status ACTIVE
```

**Правила.**

- **Создание пункта.** Пункт создаётся в той же транзакции, в которой у проекта с `requires_strategy_session = true` появляется ответственный. При смене ответственного до `HELD` меняется `owner_user_id`. Для Adwave (`requires_strategy_session = false`) пункт и событие не создаются: `assertStrategySession()` уже бросает `STRATEGY_SESSION_NOT_REQUIRED`, тест это закрепляет.
- **Участники.** Владелец пункта и хотя бы один «согласующий» — пользователь, у которого есть `strategy_session.write` с областью `ALL` в направлении проекта. Согласующих находит `role-holders.ts` по праву, а не по коду роли CEO (ADR-26). Интерфейс подставляет их по умолчанию.
- **Отмена.** `POST /events/:id/cancel` возвращает пункт в `REQUIRED` и снимает указатель. Отменённое событие остаётся в истории, следующая попытка создаёт новое. Дубля нет: в каждый момент открыто одно событие.
- **Перенос и согласование.** Перенос вызывает уже существующий `revisedSchedule()`, который сбрасывает согласование. «Проведена» требует согласованной даты (`EVENT_APPROVAL_REQUIRED`). Отметить проведение может уполномоченный участник (`strategy_session.write` в области записи).
- **Результат.** План на 3–6 месяцев в CRM не загружается и не ведётся (ТЗ §6). После `HELD` можно пересмотреть сложность (D7) и состав команды (D3).
- **Перенос в задачник.** Когда появится общий задачник, миграция создаст по одной задаче `STRATEGY_SESSION` на пункт и заполнит `task_id`. Уникальность `task_id` и ключ `project_id` исключают дубли.

### D9. Календарь и события на целый день

- Новая колонка `events.all_day boolean NOT NULL DEFAULT false`. Для события на целый день `starts_at` — полночь первого дня в `Asia/Almaty`, `ends_at` — полночь дня после последнего (исключительно). CHECK: при `all_day` значение `ends_at` не NULL и больше `starts_at`. Перевод дат во время делает `platform/time` (ADR-19). DTO принимает `{ allDay: true, startsOn, endsOn }` или `{ startsAt, endsAt }`, но не оба варианта сразу.
- `GET /events` получает фильтр `participant=me`: события, где текущий пользователь или его карточка сотрудника — участник. Календарь CEO и маркетолога строится одним запросом, область `eventsInScope()` не расширяется.
- Отдельный календарный движок не строится (ТЗ §8): общего в системе нет, поэтому экран календаря — повестка по дням с переключением недели и месяца поверх `GET /events?from&to`.

### D10. Чат проекта

Формат чата не утверждён (ТЗ §7). Используется существующая точка интеграции `communication_channels`. В карточке показывается ссылка на чат, если она сохранена. Если её нет, выводится состояние «Чат не подключён» и, при `project.write`, кнопка «Добавить ссылку». Чат не имитируется и не создаётся автоматически. Автоматизация остаётся открытой задачей.

### D11. Журнал проекта

`GET /projects/:id/history` (`project.read`, постранично) возвращает записи `audit_log` по проекту и его дочерним сущностям: периодам, назначениям, распределению объёмов и пункту стратсессии. Записи событий Work связаны по `context.projectId`. Образец — `DealChanges` из `sales/application/deal-changes.ts`.

- Поля фильтруются **на сервере для каждой записи**: финансовые (`unitPrice`, `totalPrice`, суммы, курс) — только при `project.finance.read`, ставки (`rate`, `paymentTermId`) — только при `compensation.read`. Люди передаются только как `id` (§12.4), имена подставляет presenter из справочника пользователей и сотрудников.
- Журнал только читается: `audit_log` уже защищён `grants.sql`.

### D12. Защита от одновременных изменений

Везде используется `version` (ADR-6): `PATCH`, `status`, `complexity`, `team/confirm` и операции со стратсессией начинаются с `claimVersion()`. Frontend на `409 CONCURRENT_MODIFICATION` показывает «Данные изменились, обновите карточку» и перечитывает запрос (ТЗ §8).

## 3. Модель данных и миграции

Порядок миграций и метки времени согласуются с Developer 2 до первого коммита (ТЗ §2). Предлагается брать метки `2026121012xxxx` и позже, а Developer 2 сообщает свои. Каждая миграция:

- проверяется по `backend/docs/migrations.md` и Squawk;
- обновляет `migrations.int-spec.ts`, если меняет таблицу с рабочим экраном;
- обновляет `expected-schema.ts` и `db-constraints.md` командой `UPDATE_DOCS=1 npm run test:e2e -w backend -- db-schema`;
- добавляет права новой таблицы в `infra/db/grants.sql` и `RUNTIME_EXCEPTIONS` теста `db-roles.int-spec.ts`.

| № | Миграция | Содержание |
|---|---|---|
| M1 | `…_project_lifecycle` | `ALTER TYPE "ProjectStatus" RENAME VALUE 'LAUNCH' TO 'TEAM_FORMING'`; `ADD VALUE 'PREPARATION'`; `projects.team_confirmed_at`, `team_confirmed_by_id` и CHECK «оба или ни одного»; колонки сложности D7 и CHECK; DEFAULT статуса `TEAM_FORMING` |
| M2 | `…_complexity_three_levels` | Предохранитель: на уровни > 3 нет ссылок. Удаление уровней 4–5, переименование 1–3 в «Низкая/Средняя/Высокая». Решение ПМ — [В3](#10-вопросы-к-пм) |
| M3 | `…_assignment_terms` | `project_assignments.payment_term_id` с составным FK и индексом; `end_comment varchar(1000)` и CHECK для `REPLACED/REMOVED`. Триггер истории назначений разрешает менять `payment_term_id` только у открытого назначения |
| M4 | `…_project_strategy_sessions` | Enum `StrategySessionStatus`, таблица D8, `uq_events_id_project` на `events(id, project_id)`, FK, CHECK, права в `grants.sql`: `INSERT` и `UPDATE` без `DELETE` |
| M5 | `…_events_all_day` | `events.all_day`, CHECK `ck_events_all_day` |

Удалять ничего не нужно, кроме уровней сложности 4–5 под предохранителем. Старые проекты и связи сохраняются, их переносит тест миграций.

## 4. Контракт API

Все ответы описываются в OpenAPI (`ApiDataResponse`, `ApiErrors`). После изменений выполняются `npm run openapi -w backend` и `npm run api:generate -w frontend`. Каждый новый маршрут — строка в `EXPECTED_ACCESS`.

### Новые маршруты

| Маршрут | Право | Назначение |
|---|---|---|
| `GET /projects/launch-queue` | `project.create` | Сделки «ожидают запуска»: подписанный основной договор без проекта и проблемы из `assessLaunchReadiness()` |
| `GET /preliminary-teams` | `preliminary_team.read` | Сделки на этапе согласования договора (1.8) и их предподбор, страницами |
| `GET /projects/:id/candidates` | `project.team.write` | Доступные специалисты по роли, их назначения и норматив при наличии права |
| `GET /projects/:id/target-candidates` | `project.target.assign` | То же для тимлида: только таргетологи его команды |
| `POST /projects/:id/team/confirm` | `project.team.write` | Утвердить или отклонить кандидатов из подбора |
| `PUT /projects/:id/complexity` | `project.write` | Оценка сложности с комментарием |
| `GET /projects/:id/history` | `project.read` | Журнал проекта с фильтрацией полей |
| `GET /projects/:id/strategy-session` | `project.read` | Пункт стратсессии и его событие (`404`, если пункт не требуется) |
| `PUT /project-assignments/:id/payment-term` | `compensation.write` | Ручная ставка назначения с основанием |

### Изменяемые маршруты

| Маршрут | Изменение |
|---|---|
| `POST /deals/:id/project` | Идемпотентен: существующий проект возвращается со `200`, новый — с `201`, неполные данные дают `422` с `details.problems`. Опциональные поля `startsOn/endsOn` остаются для ручного повтора. Лишь при `EXISTS` переданные значения игнорируются, и это задокументировано |
| `GET /projects` | Фильтр `responsibleUserId`; в элементе — `teamSummary { count, members[≤5] }`, `latestPeriod.prolongationDueOn`, `contractAmountKzt` только при `project.finance.read` |
| `GET /projects/:id` | `complexity { levelId, name, comment, assessedAt, assessedBy }`, `teamConfirmedAt`, `strategySessionStatus`, `channel` |
| `POST /projects/:id/status` | Новые коды статусов и условия D2 |
| `GET /projects/:id/assignments` | `stage`, `endComment`, `paymentTermId` и `rate` с `rateStatus` по праву, кандидаты отдельным списком `preliminary` |
| `POST /project-assignments/:id/replace`, `…/end` | Обязательная `reason` |
| `GET /projects/:id/scope-items` | `allocatedVolume`, `unallocatedVolume` |
| `POST /events`, `PATCH /events/:id` | `allDay`, `startsOn/endsOn`; для стратсессии — единственность через пункт |
| `GET /events` | Фильтр `participant=me` |

### Новые коды ошибок (`constraint-errors.ts` и словарь ошибок)

| Код | HTTP | Текст |
|---|---|---|
| `PROJECT_LAUNCH_START_MISSING` | 422 | В договоре не указана дата начала работ |
| `PROJECT_LAUNCH_SCOPE_EMPTY` | 422 | В согласованной версии договора нет позиций работ |
| `PROJECT_LAUNCH_UNIT_MISSING` | 422 | У позиции договора не указана единица работ |
| `PROJECT_TEAM_UNDECIDED` | 422 | Примите решение по каждому кандидату из подбора |
| `PROJECT_TEAM_NOT_CONFIRMED` | 422 | Сначала утвердите состав команды |
| `PROJECT_ALREADY_CLAIMED` | 409 | Проект уже взял другой тимлид |
| `PROJECT_STRATEGY_SESSION_REQUIRED` | 422 | Сначала проведите стратсессию |
| `STRATEGY_SESSION_EXISTS` | 409 | У проекта уже есть стратсессия. Перенесите её дату |
| `ASSIGNMENT_REASON_REQUIRED` | 422 | Укажите причину замены или снятия |

## 5. Интеграционный контракт с Developer 2

Согласовывается письменно до начала PRJ-2. Предлагается текст для `backend/docs/integration/contract-signed.md`.

1. **Владение.** Developer 2 владеет сделкой, КП, договором, подписанием и маршрутом `POST /contracts/:id/sign`. Developer 1 владеет проектом, периодами, назначениями и календарём проекта.
2. **Порт.** Developer 1 добавляет в `modules/documents/application/` абстракцию и реестр подписчиков:

   ```ts
   export interface ContractSignedSignal {
     readonly dealId: string;
     readonly contractId: string;
     readonly contractVersionId: string;
     readonly signedById: string;
     readonly signedOn: string; // бизнес-дата
   }
   export type ProjectLaunchOutcome =
     | { status: 'CREATED' | 'EXISTS'; projectId: string }
     | { status: 'BLOCKED'; problems: readonly LaunchProblem[] };
   export abstract class ContractSignedHook {
     abstract mainContractSigned(
       access: AccessContext,
       signal: ContractSignedSignal,
     ): Promise<ProjectLaunchOutcome | null>; // null — подписчика нет
   }
   ```

3. **Вызов.** Developer 2 вызывает порт **после** фиксации транзакции подписания основного договора, а не приложения, и добавляет результат в ответ подписания как `projectLaunch`. Исключение порта не отменяет подписание: Documents его логирует по `requestId` и возвращает `projectLaunch: { status: 'BLOCKED', problems: [{ code: 'INTERNAL' }] }`.
4. **Поля договора, на которые опирается запуск:** `deal.status`, `deal.directionId`, `deal.clientId`, `contract.kind`, `contract.status`, `contract.currentVersionId`, `contract.signedOn`, `version.periodLength`, `version.periodUnit`, `version.startsOn`, `version.endsOn`, `version.amountKzt`, `items[].workUnitId`, `items[].quantity`, `items[].serviceId`, `items[].packageId`, `items[].nameSnapshot`. Developer 2 предупреждает об изменении или переименовании любого из них. `DocumentsFacade.signedContract()` и `signedVersion()` уже существуют — остаются ими.
5. **Тестовый контракт.** Пока подписание у Developer 2 не готово, Developer 1 тестирует запуск на фабрике подписанного договора (`test/support/contracts.ts`) и на заглушке порта. Сквозной сценарий принимается после интеграции, статус фиксируется в Trello.
6. **Общие файлы:** `schema.prisma`, `migrations/`, `access-catalog.ts`, `EXPECTED_ACCESS`, `openapi.json`, `schema.d.ts`, `api-routes.md`. Конфликты решаются ребейзом на свежий `main` перед ревью, сгенерированные файлы пересоздаются, а не сливаются руками.

## 6. Доступ

Права ролей по умолчанию — строки `role_grants` в миграции вместе с эталоном `test/support/default-role-grants.ts`. У системных ролей они задаются в `SYSTEM_ROLE_GRANTS` (ADR-26). Новых разрешений не вводится: ручная ставка — `compensation.write`, утверждение состава — `project.team.write`, оценка сложности — `project.write`.

| Роль (по умолчанию) | Что должно быть по ТЗ §9 | Что проверить или сделать |
|---|---|---|
| CEO | Все проекты; согласование стратсессии | `project.read ALL`, `strategy_session.write ALL`; без `project.team.write` и `compensation.write` — проверить по ТЗ: «запись только в рамках разрешённых действий» |
| Опер. директор | Все проекты; сложность, команда, передача Adwave; финансы — отдельно | Уже есть `project.create/write/team.write/handover/scope.assign`. `compensation.write` есть по решению №3 ТЗ №3 |
| Тимлид | Только переданные Adwave и свои; таргетолог своей команды | `project.distribution.read ALL` и `project.target.assign`; e2e: чужой проект и ставки → `404` или поля нет |
| Опер. маркетолог | Свои проекты Qaitadan, команда, объёмы, стратсессия; без чужих зарплат и маржи | `project.read ASSIGNED`, `project.scope.all.read ASSIGNED`, `strategy_session.write ASSIGNED`; без `compensation.read` чужих |
| Исполнитель | Свои проекты, минимальный состав, свои объёмы и события | `project.read ASSIGNED`, `team.read ASSIGNED`, `project.scope.read ASSIGNED`, `event.read PARTICIPANT`; без цен, ставок и полного договора |
| РОП | Не видит проект после подписания | Аудит текущих `role_grants`: в эталоне у одной из ролей есть `project.link.read`, проверить, кому она выдана. e2e: РОП → `GET /projects/:id` — `404` |
| Финансист, бухгалтер | Только финансовый контекст по ТЗ №2 | `project.link.read` и `project.finance.read` без команды и объёмов исполнителей |
| Администратор | Без бизнес-прав | Уже так (ADR-26) |
| Внешний партнёр, МОП, юрист | Автоматически ничего | Назначение FREELANCER без аккаунта не создаёт доступа |

Проверки на сервере:

- область записи — через `scopeWhere()` **до** пагинации, в списках, карточке, журнале, календаре и `candidates`;
- поля — через `access.allows()` для каждой записи;
- поиск и фильтры — только по видимым полям;
- снятие назначения сразу закрывает доступ: это уже есть по ADR-23, e2e повторяется для новых маршрутов;
- совмещение ролей не расширяет чужую область.

e2e нового раздела проверяет **и роль по умолчанию, и настраиваемую роль**, собранную только из нового ресурса (CLAUDE.md).

## 7. Frontend

### Структура

```
frontend/src/features/projects/
  ProjectsPage.tsx            // реестр: DataTable, FilterBar, usePagedQuery
  projectColumns.tsx
  ProjectFilters.tsx          // направление (из шапки), статус, ответственный, поиск
  card/
    ProjectCardPage.tsx       // RecordHeader, вкладки в адресе ?tab=
    MainTab.tsx               // сроки, статус, сложность, ответственный, клиент/договор (только доступный контекст), чат
    TeamTab.tsx               // текущие, кандидаты из подбора, прошлые назначения
    ScopeTab.tsx              // позиции, единицы, план, распределение, остаток
    StrategySessionTab.tsx    // только при requiresStrategySession
    HistoryTab.tsx            // журнал, LoadMore
  modals/
    AssignModal.tsx  ReplaceModal.tsx  EndAssignmentModal.tsx
    ConfirmTeamModal.tsx  ComplexityModal.tsx  StatusModal.tsx
    PaymentTermModal.tsx  AllocationModal.tsx  ScheduleSessionModal.tsx
  LaunchQueueTab.tsx          // «Ожидают запуска», опер. директор
  PreliminaryTeamsTab.tsx     // «Подбор команды» по сделкам 1.8
  api.ts  schema.ts  access.ts  statuses.ts
frontend/src/features/calendar/
  CalendarPage.tsx  AgendaView.tsx  api.ts
```

### Маршруты (`SECTIONS`)

Раздел «Проекты» получает вкладки:

- `projects` — реестр, `detail` — карточка;
- `launch` — «Ожидают запуска», право `project.create`;
- `preliminary` — «Подбор команды», право `preliminary_team.read`.

Подбор команды по сделке 1.8 размещён в разделе проектов как «ограниченное представление» (ТЗ §8). Поэтому экран сделки Developer 2 менять не нужно: из карточки сделки достаточно ссылки `/projects/preliminary?deal=<id>`, если Developer 2 захочет её добавить.

Раздел «Календарь» получает страницу `CalendarPage`. Тест `app/sections.test.ts` и `e2e/navigation.spec.ts` обновляются вместе с меню.

### Правила экранов (ТЗ §8 и стандарты `frontend/README.md`)

- Данные загружаются через TanStack Query, ключи кэша описаны в `api.ts`. Формы — react-hook-form и zod (`schema.ts`), объёмы и деньги передаются строками (`shared/lib/decimal.ts`), подтверждения — через `useConfirm()`.
- Каждый экран обрабатывает загрузку, пустой список, ошибку, `403` (`RecordState`), `404` и `409` (повтор с перечитыванием).
- Действия скрываются по правам (`useAuth().can`), а не по ролям. Неработающие функции не показываются: колонки факта нет, кнопки «Создать чат» нет.
- Сумма и ставки рисуются только при наличии поля в ответе. Если поля нет, колонки тоже нет. «Не согласована» показывается при `rateStatus = 'NOT_AGREED'`.
- Вкладка «Стратсессия» видна, только если `project.rules.requiresStrategySession`. Для Adwave её нет.
- Используются компоненты `shared/ui`: `DataTable`, `FilterBar`, `EntityCard`, `Modal`, `Versions`, `MemberBadge`, `StatusSelect`, `Feedback`. Новые общие компоненты добавляются в `shared/ui` только без знания о фичах.

## 8. Тестирование и приёмка

| Критерий ТЗ §11 | Тест | Уровень |
|---|---|---|
| Подписанный договор создаёт ровно один проект с верными клиентом, направлением и объёмом | `project-launch.e2e-spec.ts`: подписание → проект; повторный сигнал и две параллельные попытки → `EXISTS` и один период | e2e |
| Неподписанный договор не запускает проект; неполные данные не дают фиктивных значений | Та же спека: `BLOCKED` с проблемами, проекта нет; `launch-readiness.spec.ts` | e2e и unit |
| Подбор на 1.8 не даёт активного проекта и доступа | Исполнитель-кандидат → `GET /projects/:id` `404` до утверждения, после утверждения — `200` | e2e |
| Маршрутизация Adwave, замена, внешний партнёр, история | `project-team.e2e-spec.ts`: handover, гонка двух тимлидов, FREELANCER без аккаунта, замена с причиной, журнал | e2e |
| Согласованный план не перезаписывается, превышение распределения отклонено | `scope-allocation.spec.ts` и e2e: повторный запуск, замена, распределение сверх лимита → `PROJECT_SCOPE_VOLUME_INVALID` | unit и e2e |
| Чужие проекты и закрытые поля недоступны через прямые ID | `project-access.e2e-spec.ts`: матрица §6, по каждому маршруту, включая журнал и календарь | e2e |
| Стратсессия: один пункт, одно событие, перенос без дублей, проведение; Adwave — нет | `strategy-session.e2e-spec.ts`: два `POST /events` → `409`, перенос сохраняет `id`, отмена → `REQUIRED`; Adwave → `STRATEGY_SESSION_NOT_REQUIRED` | e2e |
| Данные сохранены | `migrations.int-spec.ts`: demo-проекты до и после M1–M5 | integration |
| Frontend-сценарии | Vitest + MSW: реестр и фильтры, назначение, замена, утверждение, план, история, `403/409`, скрытые действия | unit |
| Сквозной сценарий в браузере | `infra/test/ui.test.sh`: опер. директор запускает проект из очереди → команда → маркетолог назначает стратсессию → CEO согласует → проведена → «В работе»; Adwave — handover → тимлид → таргетолог | Playwright |

Перед каждым коммитом из корня запускаются `npm run check` и `npm run build`, перед PR — `npm run test:e2e -w backend`. Отчёт о приёмке — `backend/docs/PROJECTS_REPORT.md` и `frontend/docs/FE_PROJECTS_REPORT.md`, по образцу ТЗ №3.

## 9. План PR, оценки и риски

Решение тимлида от 10.12.2026: вся задача делается в одной ветке `feat/projects-teams-strategy-sessions` от `main`, каждая подзадача ниже — отдельный коммит (Conventional Commits, без трейлера `Co-Authored-By`). Колонка «Ветка» — область коммита. Push, PR и merge выполняет тимлид.

| Подзадача | Ветка | Содержание | Зависит от | Оценка, дней |
|---|---|---|---|---|
| PRJ-0 | `docs/prj-0-plan` | Этот план, ADR-27, черновик `integration/contract-signed.md`, термины в `glossary.md` (кандидат из подбора, пункт стратсессии, очередь запуска) | — | 0,5 |
| PRJ-1 | `feat/prj-1-lifecycle` | M1, M2, статусы D2, сложность D7, журнал D11, фильтры и сводка реестра, утверждение состава D3 п. 2 (нужно для условий перехода D2). **Выполнена 10.12.2026** | PRJ-0 | 1,5 |
| PRJ-2 | `feat/prj-2-launch` | Порт D1, `assessLaunchReadiness`, идемпотентный запуск, очередь запуска, кандидаты вместо авто-конвертации (D3, п. 1). **Выполнена 10.12.2026** | PRJ-1, контракт §5 | 1,5 |
| PRJ-3 | `feat/prj-3-team` | M3, `candidates`, причина замены, условия оплаты и ручная ставка D5, гонка тимлидов D4, остаток объёмов D6, `preliminary-teams` | PRJ-1 | 2 |
| PRJ-4 | `feat/prj-4-strategy-session` | M4, M5, пункт стратсессии, интеграция Work↔Projects, all-day, `participant=me` | PRJ-1 | 1,5 |
| PRJ-5 | `feat/prj-5-projects-ui` | Реестр, карточка («Основное», «История»), статус, сложность, очередь запуска | PRJ-1, PRJ-2 (OpenAPI) | 1,5 |
| PRJ-6 | `feat/prj-6-team-scope-ui` | Вкладки «Команда» и «Объёмы», подбор команды, модалки | PRJ-3 | 1,5 |
| PRJ-7 | `feat/prj-7-strategy-calendar-ui` | Вкладка «Стратсессия», раздел «Календарь» | PRJ-4 | 1 |
| PRJ-8 | `test/prj-8-acceptance` | Матрица доступа §6, Playwright по обоим направлениям, отчёты, seed демо-проектов обоих направлений | все | 1 |

**Итого ≈ 12 дней разработчика**, критический путь — PRJ-0 → PRJ-1 → PRJ-3 → PRJ-6 → PRJ-8.

PRJ-2, PRJ-3 и PRJ-4 после PRJ-1 независимы, PRJ-5…7 идут каждый за своим backend-PR. Схема Prisma и миграции общие, поэтому backend-PR вливаются по очереди, а следующий ребейзится.

**P0, без которого задача не принимается:** PRJ-0…3, PRJ-5 и PRJ-6. **P1, обязательный для завершения:** PRJ-4 и PRJ-7. PRJ-8 замыкает обе группы.

### Риски

| Риск | Влияние | Что делаем |
|---|---|---|
| Срок 11.12 — завтра, объём ≈ 12 дней | Срыв срока | Сегодня внести оценку и блокеры в Trello, предложить ПМ поэтапную сдачу: P0 backend → P0 frontend → P1 |
| Подписание у Developer 2 не готово или меняет поля | Сквозной запуск не принять | Порт и тестовый контракт §5, фабрики, приёмка сквозного сценария после интеграции |
| Параллельные миграции двух разработчиков | Конфликты `schema.prisma` и порядок применения | Согласованные метки, маленькие миграции, ребейз перед ревью |
| Шкала сложности 3 против 5 в справочнике | Переделка M2 | Снят: ПМ выбрал три уровня ([В3](#10-вопросы-к-пм)) |
| Модуль уже разросся (`projects`, около 3,8 тыс. строк) | Сложное ревью | Новые сценарии — отдельными use case (`launch-project`, `confirm-team`, `strategy-session`), без раздувания `assignments.service.ts` |

## 10. Вопросы к ПМ

**Решено с ПМ 10.12.2026: по всем вопросам принят вариант из колонки «Предложение по умолчанию».** Шкала сложности — три уровня (M2 выполняется), переход в «В работе» — вручную.

| № | Вопрос | Решение | Влияет на |
|---|---|---|---|
| В1 | Откуда брать дату начала первого периода, если в договоре её нет? | Дата подписания `signedOn`; если и её нет — запуск блокируется | D1, PRJ-2 |
| В2 | Если при подписании не хватает проектных данных — подписание проходит, а проект ждёт в очереди запуска? | Да: подпись не откатывается, опер. директор видит проблемы и повторяет запуск | D1, контракт с Developer 2 |
| В3 | Шкала сложности: три уровня вместо текущих пяти в справочнике направлений? | Три уровня для обоих направлений | M2 |
| В4 | Переход в «В работе» после стратсессии — автоматически или вручную опер. директором? | Вручную, кнопкой с проверкой условий | D2 |
| В5 | Кто «CEO как участник согласования», если CEO несколько? | Все держатели `strategy_session.write ALL` в направлении подставляются по умолчанию, маркетолог может убрать лишних | D8 |
| В6 | Может ли проект Adwave взять второй тимлид, например для двух таргетологов? | Нет: первый тимлид становится ответственным, второго таргетолога назначает он или опер. директор | D4 |
| В7 | Нужна ли повторная фиксация «Состав утверждён» после замены участника? | Нет: замену уже выполняет опер. директор, факт виден в журнале | D3 |
