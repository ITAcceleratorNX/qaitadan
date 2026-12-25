# Qaitadan CRM — ERD

## КП и документы: изменения 09.12.2026

`Proposal.sourceCalculationId` связывает КП с конкретной версией расчёта
в той же сделке через составной FK. `ProposalConfirmation` связан с КП
один-к-одному, хранит дату и комментарий клиента, автора и момент фиксации.
Роль приложения не может обновлять или удалять подтверждения.
Договор сохраняет прежнюю цепочку `ContractVersion.sourceProposalId`;
расчёт достижим через КП, дополнительные копии финансового снимка не создаются.
Подробности и порядок миграций: [план документов](DOCUMENTS_IMPLEMENTATION_PLAN.md).

Схема соответствует миграциям Prisma (`prisma/schema.prisma`). На диаграмме нет причин отказа и непродления (`deal_loss_reasons`, `prolongation_refusal_reasons`).

Диаграммы — логические, по модулям. Физическая схема — все внешние ключи, `CHECK`, `EXCLUDE`, UNIQUE-индексы и триггеры с определениями — генерируется из базы после миграций: [db-constraints.md](db-constraints.md). Термины — [glossary.md](glossary.md).

## Диаграмма (каталог и сотрудники)

```mermaid
erDiagram
  Service ||--o{ ServiceSpecialization : requires
  Specialization ||--o{ ServiceSpecialization : skill
  Service |o--o{ CatalogPriceVersion : price_history
  Package |o--o{ CatalogPriceVersion : price_history
  User |o--o{ CatalogPriceVersion : authored
  Service ||--o{ PackageItem : optional_link
  Package ||--o{ PackageItem : contains
  WorkUnit |o--o{ Service : volume_unit
  WorkUnit |o--o{ PackageItem : volume_unit
  WorkUnit |o--o{ PaymentTerm : rate_unit
  WorkUnit |o--o{ PaymentTerm : tier_unit
  WorkUnit |o--o{ RoleRateCard : rate_unit
  WorkUnit |o--o{ CapacityNorm : volume_unit

  User ||--o{ UserRole : has
  UserRole ||--o{ UserRoleDirection : limited_to
  Direction ||--o{ UserRoleDirection : granted_in
  ProjectRole ||--o{ Direction : prolongation_owner
  Direction ||--o{ ProjectComplexityLevel : has_five
  User |o--o{ ExchangeRate : entered
  User ||--o{ AuthSession : has
  User |o--o| Employee : account
  Employee ||--o{ EmployeeSpecialization : has
  Specialization ||--o{ EmployeeSpecialization : tagged
  Specialization ||--o{ SpecializationDirection : available_in
  Direction ||--o{ SpecializationDirection : allows
  Specialization |o--o{ ProjectRole : required_skill
  Employee ||--o{ EmployeeDirection : works_in
  Direction ||--o{ EmployeeDirection : includes
  Direction |o--o{ Service : "null = all"
  Direction |o--o{ Package : "null = all"
  Employee ||--o{ PaymentTerm : paid_by
  Specialization |o--o{ PaymentTerm : variable_scope
  Direction |o--o{ PaymentTerm : variable_scope
  RoleRateCard |o--o{ PaymentTerm : source_version
  ProjectAssignment |o--o{ PaymentTerm : "null = base terms"
  PaymentTerm ||--o{ PaymentTermTier : has
  Specialization |o--o{ CapacityNorm : specialization_norm
  Specialization |o--o{ RoleRateCard : base_rate_scope
  RoleRateCard ||--o{ RoleRateCardTier : has
  ProjectRole |o--o{ CapacityNorm : legacy_role_norm
  Employee |o--o{ CapacityNorm : personal_norm
  ProjectRole ||--o{ RoleRateCard : base_rates
  Employee ||--o{ ProjectAssignment : assigned
  Project ||--o{ ProjectAssignment : has

  Employee {
    string fullName
    enum category
    bool isProjectPerformer
    bool isOrganization
    string position
    uuid managerUserId
    uuid userId UK
    date consentGivenOn
    enum consentBasis
    datetime anonymizedAt
    bool isActive
    int version
  }

  EmployeeSpecialization {
    uuid employeeId PK
    uuid specializationId PK
    enum level "optional JUNIOR MIDDLE SENIOR"
  }

  Specialization {
    string code UK "null or fixed"
    string name UK
    bool isActive
    bool isSystem
  }

  WorkUnit {
    string code UK
    string name UK
    int quantityPrecision
    bool isActive
  }

  PaymentTerm {
    uuid assignmentId "null = employee terms"
    uuid specializationId FK
    uuid directionId FK
    uuid baseRateCardId FK
    uuid tierUnitId FK
    int plannedProjectsPerPerson
    string reason
    uuid createdById FK
    enum scheme
    decimal fixedAmount
    decimal perProjectAmount
    decimal unitRate
    string currency
    date validFrom
    date validTo
  }

  PaymentTermTier {
    decimal fromVolume
    decimal toVolume
    bool fromInclusive
    bool toInclusive
    decimal rate
  }

  CapacityNorm {
    uuid id PK
    uuid specializationId FK
    uuid projectRoleId FK "legacy scope"
    uuid employeeId FK
    uuid directionId FK "null = all"
    string level "optional"
    string context "EMPLOYEE or PROJECT"
    int periodCount "optional with periodUnit"
    string periodUnit "DAY WEEK MONTH YEAR"
    enum metric
    uuid workUnitId FK
    decimal value "nullable target"
    decimal minValue "nullable range"
    decimal maxValue "nullable range"
    string comment "required without numbers"
    bool isActive
    int version
    date validFrom
    date validTo

  }

  RoleRateCard {
    uuid specializationId FK
    uuid projectRoleId "legacy link, preserved"
    uuid directionId "null = both directions"
    enum scheme
    decimal baseSalary "nullable KZT"
    int plannedProjectsPerPerson "nullable integer"
    decimal ratePerProject "nullable KZT"
    uuid workUnitId FK
    string reason
    bool isActive
    int version
    uuid createdById FK
    date validFrom
    date validTo
  }

  RoleRateCardTier {
    decimal fromVolume
    decimal toVolume "nullable"
    bool fromInclusive
    bool toInclusive
    decimal rate "KZT"
  }

  AuthSession {
    uuid id PK
    uuid userId FK
    string tokenHash
    datetime expiresAt
    datetime revokedAt
    enum revokedReason
  }

  UserRole {
    uuid userId PK
    enum role PK
    uuid grantedById
  }

  UserRoleDirection {
    uuid userId PK
    enum role PK
    uuid directionId PK
  }

  Direction {
    string code UK
    string name UK
    string color
    string contractNumberPrefix UK
    bool requiresStrategySession
    enum teamAssignmentMode
    uuid prolongationOwnerRoleId
    int prolongationLeadDays
    bool isActive
  }

  ProjectRole {
    string code UK
    string name UK
    bool isActive
  }

  ProjectComplexityLevel {
    uuid directionId
    int level "1-5"
    string name
    decimal coefficient
  }

  ExchangeRate {
    string currency
    date rateDate
    decimal rateToKzt
    enum source
  }

  Service {
    string name
    enum type
    string billingUnit
    string workScope
    decimal unitPrice
    uuid directionId
    decimal baseVolume
    date validFrom
    date validTo
    uuid responsibleEmployeeId
    bool isActive
    int version
  }

  Package {
    string name
    decimal price
    uuid directionId
    date validFrom
    date validTo
    uuid responsibleEmployeeId
    bool isActive
    int version
  }

  PackageItem {
    enum source
    string name
    string workScope
    decimal quantity
    decimal unitPrice
    decimal volume
  }

  ProjectAssignment {
    uuid projectId FK "null for preliminary"
    uuid dealId FK "null for confirmed"
    uuid projectRoleId FK
    enum stage
    date validFrom
    date validTo "exclusive"
    enum endReason
    uuid sourceAssignmentId FK
    uuid replacedByAssignmentId FK
    int version
  }
```

## Продажи (PR-3)

```mermaid
erDiagram
  Client ||--o{ ClientContact : contacts
  Client ||--o{ Deal : deals
  ClientContact |o--o{ Deal : same_client
  User ||--o{ Deal : responsible
  Direction |o--o{ Deal : direction
  DealLossReason |o--o{ Deal : lost_reason
  Deal ||--o{ DealStageHistory : transitions
  Deal ||--o{ Proposal : versions
  Deal |o--o| Proposal : approved_same_deal
  Proposal ||--o{ ProposalItem : snapshots
  Service |o--o{ ProposalItem : optional_source
  Package |o--o{ ProposalItem : optional_source
  WorkUnit |o--o{ ProposalItem : volume_unit
  Deal ||--o{ DealNote : journal
  User ||--o{ DealNote : author
```

`clients.inn` переименован в `bin_iin`; непустой `clients.contacts` останавливает миграцию до DDL. Вместо JSON-контактов — `client_contacts` с согласием и обезличиванием. `deal_stage_history` доступна приложению только для чтения и добавления. Согласованное КП и контакт закреплены составными FK. Снимки КП и его позиций защищены триггерами. Полный список ограничений, предохранитель и индексы проверяют `sales-schema.int-spec.ts`, `migrations.int-spec.ts`, `db-schema.int-spec.ts`.

### ТЗ «Клиенты и продажи» (миграция `20261208180000_deal_notes`)

- **Новая таблица `deal_notes`** — журнал потребностей и коммуникаций сделки: `kind` (`DealNoteKind`: `NEED`, `COMMUNICATION`, `EXTERNAL_DATA`, `COMMENT`), `stage` — этап сделки на момент записи, `text` до 4000 символов, `created_by_id`, `created_at`. Связи: `fk_deal_notes_deal_id` → `deals`, `fk_deal_notes_created_by_id` → `users`, обе `RESTRICT`.
- **Ограничения:** `ck_deal_notes_text` — текст не пустой; `ck_deal_notes_external_stage` — внешние данные только на этапах 1.4–1.7. Индексы `ix_deal_notes_deal_id (deal_id, created_at)` и `ix_deal_notes_created_by_id`.
- **Права БД:** приложению — только `SELECT` и `INSERT` (`infra/db/grants.sql`, `RUNTIME_EXCEPTIONS` в `db-roles.int-spec.ts`). В `audit_log` пишется факт записи (`DealNote`: сделка, вид, этап) без текста: в нём бывают личные данные клиента.
- **Порядок миграций:** после `20261208170000_performer_workload_access`; существующие таблицы не меняются, перенос данных не нужен.
- **Без изменения схемы:** история изменений сделки (`GET /deals/:id/changes`) читает `audit_log`; проверка дублей (`POST /clients/duplicates`) нормализует название, БИН/ИИН, телефон и e-mail запросом к `clients` и `client_contacts`; клиент со сделкой создаются одной транзакцией (`POST /deals/with-client`).

### ТЗ «Калькулятор проекта» (миграция `20261209100000_calculation_resources`)

- **Версия расчёта — КП вида `CALCULATION`.** Состав услуг — `proposal_items` (пакет раскрывается в услуги), цена для клиента — `total_amount` (0 в черновике = «не указана»). Номер версии расчёта — порядковый среди расчётов сделки; `version_no` общий с КП. Списки и действия КП (`/deals/:dealId/proposals`, `/proposals/:id`) версии расчёта не показывают.
- **Новая таблица `calculation_resources`** — плановая команда: `project_role_id`, `quantity` 1–100, `participates`, `units` (сдельная ставка), `manual_amount` (ручная). `ck_calculation_resources_values`, `uq_calculation_resources_line (proposal_id, line_no)`, `trg_calculation_resources_locked` — та же функция, что у позиций КП: после фиксации состав не меняется.
- **Фиксация:** статус КП `DRAFT → APPROVED` (`locked_at`), снимок — `economics_calculations` + `economics_fot_lines` (существующие неизменяемые таблицы), прежняя зафиксированная версия — `SUPERSEDED`. Ставки — действующие `role_rate_cards` роли (ставка направления заменяет общую), профиль — действующий `financial_parameter_sets`.
- **Правила этапов:** переход на 1.5 и 1.7 требует зафиксированной версии; менять расчёт можно на 1.4–1.6.
- **Без миграции прав:** чтение — `deal.finance.read`, изменение — `deal.write`; строки ставок — только с `base_rates.read`, профиль — с `finance.parameters.read`.

## Документы (PR-4)

```mermaid
erDiagram
  Deal ||--o{ Contract : same_client
  Contract |o--o{ Contract : appendix_same_deal
  Contract ||--|{ ContractVersion : versions_same_deal
  Contract |o--o| ContractVersion : current_same_contract
  Proposal |o--o{ ContractVersion : source_same_deal
  ContractVersion ||--o{ ContractItem : snapshots
  ContractItem |o--o{ ContractItem : parent_same_version
  ContractVersion ||--o{ ContractApproval : decisions
  User ||--o{ ContractApproval : approver
  User |o--o{ Contract : signed_by
  Direction ||--o{ DocumentCounter : kind_year
  Deal |o--o{ Document : typed_binding
  Contract |o--o{ Document : typed_binding
  ContractVersion |o--o{ Document : typed_binding
```

`contracts.project_id` удалён; проект ссылается на договор через `projects.contract_id` (PR-5). Валюта, курс, скидка, период и позиции хранятся в версии договора независимо от КП и каталога. Составные FK сохраняют принадлежность версии договору, а исходного КП и родительского договора — сделке. Триггеры блокируют содержимое переданной на согласование версии и её позиций, а также правку/удаление подписанного заголовка. `contract_approvals` доступны `app_runtime` только для чтения и добавления. Нумерация разделена по направлению/виду/бизнес-году и защищена атомарным счётчиком и UNIQUE. `documents.entity_type/entity_id` заменены типизированными FK с CHECK наличия хотя бы одной связи; на каждом FK есть индекс. Непустые старые `contracts` или `documents` останавливают миграцию до DDL. Проверки: `contracts-schema.int-spec.ts`, `migrations.int-spec.ts`, `db-schema.int-spec.ts`, `db-roles.int-spec.ts`.

## Проекты (PR-5)

```mermaid
erDiagram
  Deal ||--o| Project : origin_same_direction_client
  Contract ||--o{ Project : signed_same_deal
  Direction ||--o{ Project : belongs_to
  ProjectComplexityLevel |o--o{ Project : same_direction
  User |o--o{ Project : responsible
  Project ||--|{ ProjectPeriod : ordered_non_overlapping
  ContractVersion ||--o{ ProjectPeriod : source_same_deal
  ProjectPeriod |o--o| ProjectPeriod : next_same_project
  ProjectPeriod ||--o{ ProjectScopeItem : immutable_snapshots
  ContractItem |o--o{ ProjectScopeItem : same_source_version
  Project ||--o{ ProjectAssignment : confirmed
  Deal ||--o{ ProjectAssignment : preliminary
  ProjectAssignment |o--o| ProjectAssignment : converted_from
  ProjectAssignment |o--o| ProjectAssignment : replaced_by
  ProjectScopeItem ||--o{ ProjectScopeItemAssignment : distributed
  ProjectAssignment ||--o{ ProjectScopeItemAssignment : same_project
  ProjectAssignment ||--o{ ProjectAssignmentTerm : term_segments
  ProjectAssignment ||--o{ AssignmentPayPercent : same_project
  ProjectPeriod ||--o{ AssignmentPayPercent : same_project
  ProjectPeriod |o--o{ ReportingPeriod : optional_same_project
```

Миграция 9 удаляет прежние `project_services`/`project_packages` и поля назначения без переноса; непустая старая таблица останавливает её до DDL. Периоды включают обе даты, назначения используют `[valid_from, valid_to)`. История назначений сохраняет закрытие, замену и конвертацию предподбора; триггер запрещает переписывать её. Составные FK защищают направление/клиента сделки, источник периода и позиции, принадлежность распределения проекту. Решённый период и основание проекта неизменяемы. `app_runtime` не удаляет проекты/периоды/назначения и не меняет/удаляет снимки. Каскадное удаление отчётных и финансовых связей заменено на `RESTRICT`.

Проверки: `projects-schema.int-spec.ts`, `project-migration-checks.ts`, `db-schema.int-spec.ts`, `db-roles.int-spec.ts`, сценарии `projects-*.e2e-spec.ts`. Области участия и наборы полей — [ADR-23](adr/0023-project-periods-and-membership.md).

## Работа и календарь (PR-6)

```mermaid
erDiagram
  Deal |o--o{ Task : deal_context
  Project |o--o{ Task : project_context
  ProjectPeriod |o--o{ Task : period
  ProjectScopeItem |o--o{ Task : scope
  Employee ||--o{ Task : receives
  User ||--o{ Task : assigns
  Task ||--|{ TaskStatusHistory : transitions
  Task ||--o| TaskAcceptance : accepted_once
  Employee ||--o{ TaskAcceptance : performed
  ProjectScopeItem |o--o{ TaskAcceptance : contributes_fact
  Deal |o--o{ Event : deal_context
  Project |o--o{ Event : project_context
  Client ||--o{ Event : same_client
  Event ||--o{ EventParticipant : invites
  User |o--o{ EventParticipant : user
  Employee |o--o{ EventParticipant : employee
  ClientContact |o--o{ EventParticipant : client_contact
  Deal |o--o{ CommunicationChannel : deal_chat
  Project |o--o{ CommunicationChannel : project_chat
```

У задачи, события и канала ровно один родитель — сделка XOR проект. У задачи составные FK сохраняют цепочку позиции/периода/проекта, единица соответствует снимку позиции; автор и основание неизменяемы. История имеет уникальный `(task_id, seq_no)` и только добавляется. Состояние ACCEPTED требует ровно одну неизменяемую приёмку: снимок сотрудника, периода, позиции, единицы, постановщика и времени. Для задачи без единицы допустим только нулевой объём, для метрической — положительный. Факт — SQL SUM приёмок, в новом периоде он не копируется.

Событие хранит `version`, PLANNED/CONFIRMED/COMPLETED/CANCELLED, согласовавшего и время, причину отмены. Смена даты/места снимает согласование; после завершения участники неизменяемы. Участник — пользователь XOR сотрудник XOR контакт клиента этого события (составные FK). Enum типов — фундамент, API записи пока только для стратсессий по допущению №16. Канал имеет версию, уникален по привязке/провайдеру и содержит идентификатор и/или HTTPS-ссылку. Все FK индексированы; UPDATE/DELETE приёмок и истории запрещены также ролью БД. Проверки: `work-schema.int-spec.ts`, `work-calendar-schema.int-spec.ts`, `migrations.int-spec.ts`, `db-roles.int-spec.ts`; решения — [ADR-24](adr/0024-work-acceptance-and-context.md).

## Финансовый фундамент (PR-7)

```mermaid
erDiagram
  Direction |o--o{ FinancialParameterSet : optional_scope
  FinancialParameterSet ||--o{ AdminExpenseItem : contains
  Direction ||--o{ PayrollRuleSet : payroll_rules
  Direction ||--o{ PayrollRun : payroll_runs
  PayrollRuleSet |o--o{ PayrollRun : rules_version
  PayrollRun ||--o{ PayrollRunLine : snapshot
  Accrual |o--o{ PayrollRunLine : explains
  Direction ||--o{ PayrollChange : change_queue
  ProjectPeriod ||--o{ CommissionConfirmation : commission_facts
  Employee ||--o{ SalaryMonthAmount : partial_month_salary
  Employee ||--o{ SalaryStatementDirection : salary_home
  Direction ||--o{ SalaryStatementDirection : counts_salary
  Direction ||--o{ PayrollStatement : payroll_statements
  PayrollStatement ||--o{ PayrollStatementVersion : versions
  PayrollRun ||--o{ PayrollStatementVersion : built_from
  PayrollStatementVersion ||--o{ PayrollStatementLine : snapshot
  PayrollStatementVersion ||--o{ PayrollStatementEvent : decisions
  Accrual |o--o{ PayrollStatementLine : explains
  PayrollStatement |o--o{ Accrual : approves
  PayrollStatementLine ||--o{ PayrollCarryover : remainder
  PayrollStatement ||--o{ PayrollStatementCorrection : corrected_by
  Accrual ||--o| PayrollStatementCorrection : adjustment
  Employee |o--o{ AdminExpenseItem : optional_employee
  FinancialParameterSet ||--o{ EconomicsCalculation : input_source
  Proposal |o--o| EconomicsCalculation : proposal_snapshot
  ProjectPeriod |o--o{ EconomicsCalculation : period_snapshot
  EconomicsCalculation ||--o{ EconomicsFotLine : role_inputs
  ProjectRole ||--o{ EconomicsFotLine : role
  Employee |o--o{ EconomicsFotLine : optional_employee
  Employee ||--o{ Accrual : earns
  Project |o--o{ Accrual : optional_project
  ReportingPeriod |o--o{ Accrual : reporting_period
  ProjectPeriod |o--o{ Accrual : work_period
  PaymentTerm |o--o{ Accrual : copied_basis
  TaskAcceptance |o--o{ Accrual : accepted_units
  Accrual |o--o{ Accrual : adjustments
  Project |o--o{ Expense : project_expense
  Direction |o--o{ Expense : direction_expense
  User ||--o{ Expense : entered
```

Расчёт — КП XOR период, KZT, неизменяемый снимок входов и итогов с `formula_version`. `line_count` и отложенные триггеры сохраняют полный состав строк и общий ФОТ. Параметры/административные строки после активации не меняются; на область одна активная версия. Факт отдельно: приёмки, начисления и расходы. Начисления сохраняют валютный снимок и основание условий, имеют уникальный ключ, месяц с первым числом и составные FK сотрудника/проекта/периода. Каждая строка относится к расчётному месяцу (`accrual_periods`: OPEN → CONFIRMED → CLOSED); в подтверждённом месяце строки не меняются. Строка «Требует уточнения» хранит блокер без суммы. После APPROVED строка неизменна; исправление — корректировка (ADJUSTMENT) с тем же основанием, итог не отрицательный ([ADR-29](adr/0029-accrual-periods-and-project-economics.md)). Рабочие дни месяца — производственный календарь (`work_calendar_days`, `work_calendar_months`). Счета, оплаты и график имеют собственную валюту, унаследованные суммы получают KZT без пересчёта. Исходная `accruals` должна быть пустой, иначе миграция останавливается до DDL. Проверки — `finance-schema.int-spec.ts`, `finance-migration-checks.ts`, тесты ролей и API; [ADR-25](adr/0025-financial-foundation-and-excel.md).

## Доступ, сессии и журнал (PR-0g, PR-1)

```mermaid
erDiagram
  User ||--o{ UserRole : roles
  UserRole ||--o{ UserRoleDirection : directions
  Direction ||--o{ UserRoleDirection : scope
  User ||--o{ AuthSession : sessions
  User |o--o| Employee : linked_card
  User |o--o{ AuditLog : actor

  AuthSession {
    uuid id PK
    string tokenHash "текущий секрет"
    string previousTokenHash "прошлый, 10 секунд"
    timestamptz expiresAt
    timestamptz revokedAt
    enum revokedReason
  }
  AuthThrottle {
    string key PK "адрес или учётная запись"
    int attempts
    timestamptz blockedUntil
  }
  AuditLog {
    bigint id PK
    uuid actorUserId "null у команд на сервере"
    string requestId
    enum action
    string entityType
    string entityId
    json changes "без паролей и токенов"
    string reason "основание"
  }
```

Роли пользователя — строки `user_roles`, направления роли — `user_role_directions` (нужны РОП, тимлиду, опер. маркетологу и исполнителю). Одна строка `auth_sessions` — вся сессия (ADR-14), счётчики попыток входа `auth_throttles` общие для обоих экземпляров backend. `audit_log` только дополняется: у `app_runtime` нет `DELETE`, а `UPDATE` разрешён только колонке `changes` для обезличивания (§12.4). Внешнего ключа на `users` у журнала нет: он не зависит от жизненного цикла учётных записей.

## Модули

| Модуль | Таблицы | Назначение |
|--------|---------|------------|
| Доступ | `users`, `user_roles`, `user_role_directions`, `auth_sessions`, `auth_throttles` | Учётные записи, роли с направлениями, сессии и счётчики попыток входа |
| Журнал | `audit_log` | Кто, когда и что изменил, основание; только дополняется |
| Справочники | `directions`, `work_units`, `project_roles`, `project_complexity_levels`, `deal_loss_reasons`, `prolongation_refusal_reasons`, `exchange_rates` | Значения, которые меняет бизнес; обязательные приходят из миграций (ADR-10) |
| Клиенты | `clients`, `client_contacts` | Клиент и отдельные контакты с согласием |
| Каталог | `services`, `packages`, `package_items` | Справочники; архив через `is_active` |
| Продажи | `deals`, `deal_stage_history`, `deal_notes`, `proposals`, `proposal_items` | Воронка, журнал сделки и неизменяемые версии КП |
| Проекты | `projects`, `project_periods`, `project_scope_items`, `project_scope_item_assignments` | Периоды, неизменяемые снимки и распределение объёма |
| Команда | `employees`, `employee_directions`, `specializations`, `specialization_directions`, `employee_specializations`, `project_assignments` | Сотрудники и внешние исполнители; история предподбора, конвертации и замен |
| Условия оплаты | `payment_terms`, `payment_term_tiers` | Версии оклада и переменных тарифов с областями, диапазонами и ссылкой на базовую ставку |
| Отрезки условий | `project_assignment_terms` | Условия назначения с даты; `project_assignments.payment_term_id` равен последнему отрезку ([ADR-35](adr/0035-production-payroll-terms-and-rules.md)) |
| Процент для оплаты | `assignment_pay_percents` | Решения по назначению и договорному периоду: версии с причиной, последняя действует ([ADR-35](adr/0035-production-payroll-terms-and-rules.md)) |
| Нормативы и базовые ставки | `capacity_norms`, `role_rate_cards`, `role_rate_card_tiers` | Контекстные нормативы и версионируемые базовые ставки по специализации и направлению |
| Документы | `contracts`, `contract_versions`, `contract_items`, `contract_approvals`, `document_counters`, `documents` | Версии условий, приложения, согласование, подписание и файлы |
| Работа | `tasks`, `task_status_history`, `task_acceptances`, `events`, `event_participants`, `communication_channels` | Задачи, неизменяемый факт, календарь и ссылки чатов |
| Финансы | `financial_parameter_sets`, `admin_expense_items`, `economics_calculations`, `economics_fot_lines`, `accruals`, `expenses`, `invoices`, `payments`, `payment_schedule_items` | Общий профиль хранит версии числа проектов, среднего чека, налога и агрегата ежемесячных административных расходов с основанием версии; выручка вычисляется, история выбирается на дату |
| Правила зарплаты | `payroll_rule_sets` | Версии правил направления с начала месяца: один черновик, одна опубликованная на месяц, опубликованная неизменяема ([ADR-35](adr/0035-production-payroll-terms-and-rules.md)) |
| Запуски расчёта | `payroll_runs`, `payroll_run_lines`, `payroll_changes` | Версии расчёта месяца по направлению со снимком строк и очередь изменений источников; сумма к выплате хранится в `accruals` ([ADR-36](adr/0036-production-payroll-runs.md)) |
| Подтверждённые суммы | `commission_confirmations`, `salary_month_amounts` | Оплата клиента и база комиссии по договорному периоду, оклад за неполный месяц: версии с причиной, последняя действует ([ADR-36](adr/0036-production-payroll-runs.md)) |
| Ведомости Production | `payroll_statements`, `payroll_statement_versions`, `payroll_statement_lines`, `payroll_statement_events` | Одна ведомость на направление и месяц: версии со снимком строк и история решений; утверждённую можно только закрыть ([ADR-37](adr/0037-production-payroll-statements.md)) |
| Переносы и поправки ведомости | `payroll_carryovers`, `payroll_statement_corrections` | Ссылка закрытого месяца на часть ставки в следующем и поправка, которая закрыла расхождение; начисление остаётся одно ([ADR-37](adr/0037-production-payroll-statements.md)) |
| Направление оклада | `salary_statement_directions` | В чью ведомость входит общий оклад сотрудника нескольких направлений: версии с месяца и причиной ([ADR-37](adr/0037-production-payroll-statements.md)) |
| Отчётность | `reporting_periods`, `reports`, `report_confirmations` | Каркас: месяц отчёта связан с периодом сотрудничества (`reporting_periods.project_period_id`). Отчёты и их подтверждение — следующее ТЗ |

## Инварианты справочников

1. **User ≠ Employee** — карточка не создаёт учётную запись. Связать с ней можно только штатного сотрудника, внешнего — нельзя.
2. Изменение `services.unit_price`, `packages.price` или `payment_terms` не меняет уже сохранённые снимки в `contract_items` и `project_scope_items`; история `payment_terms` сохраняется отдельно.
3. Позиция пакета `MANUAL` не создаёт запись в `services`.
4. Позиция `CATALOG` хранит локальные `name` / `work_scope` / `unit_price`, независимые от исходной услуги.
5. Цена пакета (`packages.price`) ≠ ориентировочная сумма позиций (`estimatedItemsTotal`).
6. Архив = `is_active = false`; физическое удаление не используется.
7. Проверка инварианта #2: `npm run test:e2e` (тест `price-snapshots`).

8. Точность единицы работ задаёт число знаков после запятой от 0 до 3. Настройка применяется к новым и изменённым объёмам. Исторические значения сохраняются.
9. Специализация без связей в `specialization_directions` доступна в любом направлении. Эти связи описывают справочник и не предоставляют прав доступа.


## Документооборот: версии и запуск проекта

`proposal_document_info` хранит основание редакции и белый список клиентского снимка, который фиксируется при отправке. Внутренние ставки и маржа в снимок не входят. `proposal_confirmations` хранит подтверждение финального КП.

`document_contents` связывает метаданные документа с закрытым содержимым и контрольной суммой; выдача файла повторно проверяет права на его сделку, договор или шаблон. `contract_templates` хранит неизменяемые версии шаблонов и даты действия; версия договора ссылается на выбранную редакцию. `contract_reviews` — дополняемый журнал замечаний клиента, юриста и отправки.

`contract_launches` фиксирует задание запуска в той же транзакции, что подписание. Повтор после ошибки использует тот же договор и не создаёт второй проект. `project_launch_events` сохраняет единственный факт успешного запуска для последующих интеграций; внешние чаты автоматически не создаются.
