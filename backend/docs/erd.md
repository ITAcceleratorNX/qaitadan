# Qaitadan CRM — ERD

Схема соответствует миграциям Prisma (`prisma/schema.prisma`). На диаграмме нет причин отказа и непродления (`deal_loss_reasons`, `prolongation_refusal_reasons`) и связей с `work_units`: единица работ есть у услуги, позиции пакета, условий оплаты и норматива.

## Диаграмма (каталог и сотрудники)

```mermaid
erDiagram
  Service ||--o{ PackageItem : optional_link
  Package ||--o{ PackageItem : contains
  Service ||--o{ ProjectService : snapshotted
  Package ||--o{ ProjectPackage : snapshotted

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
  Specialization |o--o{ ProjectRole : required_skill
  Employee ||--o{ EmployeeDirection : works_in
  Direction ||--o{ EmployeeDirection : includes
  Direction |o--o{ Service : "null = all"
  Direction |o--o{ Package : "null = all"
  Employee ||--o{ PaymentTerm : paid_by
  ProjectAssignment |o--o{ PaymentTerm : "null = base terms"
  PaymentTerm ||--o{ PaymentTermTier : has
  ProjectRole |o--o{ CapacityNorm : role_norm
  Employee |o--o{ CapacityNorm : personal_norm
  ProjectRole ||--o{ RoleRateCard : base_rates
  Employee ||--o{ ProjectAssignment : assigned
  Project ||--o{ ProjectAssignment : has

  Employee {
    string fullName
    enum category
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

  Specialization {
    string code UK "null or fixed"
    string name UK
    bool isActive
  }

  PaymentTerm {
    uuid assignmentId "null = base"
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
    decimal rate
  }

  CapacityNorm {
    uuid projectRoleId
    uuid employeeId
    uuid directionId
    enum metric
    decimal value
    date validFrom
    date validTo
  }

  RoleRateCard {
    uuid directionId
    decimal baseSalary
    decimal plannedProjectsPerPerson
    decimal ratePerProject
    date validFrom
    date validTo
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
    decimal rateSnapshot
    string rateUnitSnapshot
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
```

`clients.inn` переименован в `bin_iin`; непустой `clients.contacts` останавливает миграцию до DDL. Вместо JSON-контактов — `client_contacts` с согласием и обезличиванием. `deal_stage_history` доступна приложению только для чтения и добавления. Согласованное КП и контакт закреплены составными FK. Снимки КП и его позиций защищены триггерами. Полный список ограничений, предохранитель и индексы проверяют `sales-schema.int-spec.ts`, `migrations.int-spec.ts`, `db-schema.int-spec.ts`.

## Модули

| Модуль | Таблицы | Назначение |
|--------|---------|------------|
| Доступ | `users` | Учётки CRM + роли |
| Клиенты/проекты | `clients`, `client_contacts`, `projects` | Клиент, отдельные контакты с согласием → проекты |
| Каталог | `services`, `packages`, `package_items` | Справочники; архив через `is_active` |
| Продажи | `deals`, `deal_stage_history`, `proposals`, `proposal_items` | Воронка и неизменяемые версии КП |
| Снимки проектов | `project_services`, `project_packages` | Прежний фундамент до PR-5 |
| Команда | `employees`, `employee_directions`, `specializations`, `employee_specializations`, `project_assignments` | Сотрудники и внешние исполнители; снимок ставки в назначении |
| Условия оплаты | `payment_terms`, `payment_term_tiers` | История условий по датам; тарифные интервалы — после финансового ТЗ |
| Нормативы и базовые ставки | `capacity_norms`, `role_rate_cards` | Загрузка по ролям и людям; ставки ролей для калькулятора |
| Документы / отчётность / финансы | см. фундамент | Без изменений в этом этапе |

## Инварианты справочников

1. **User ≠ Employee** — карточка не создаёт учётную запись. Связать с ней можно только штатного сотрудника, внешнего — нельзя.
2. Изменение `services.unit_price`, `packages.price` или `payment_terms` не меняет уже сохранённые снимки в `project_services`, `project_packages`, `project_assignments.rate_snapshot`.
3. Позиция пакета `MANUAL` не создаёт запись в `services`.
4. Позиция `CATALOG` хранит локальные `name` / `work_scope` / `unit_price`, независимые от исходной услуги.
5. Цена пакета (`packages.price`) ≠ ориентировочная сумма позиций (`estimatedItemsTotal`).
6. Архив = `is_active = false`; физическое удаление не используется.
7. Проверка инварианта #2: `npm run test:e2e` (тест `price-snapshots`).
