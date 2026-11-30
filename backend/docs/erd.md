# Qaitadan CRM — ERD

Схема соответствует миграциям Prisma (`prisma/schema.prisma`).

## Диаграмма (каталог и сотрудники)

```mermaid
erDiagram
  Service ||--o{ PackageItem : optional_link
  Package ||--o{ PackageItem : contains
  Service ||--o{ ProjectService : snapshotted
  Package ||--o{ ProjectPackage : snapshotted

  User ||--o{ UserRole : has
  User ||--o{ AuthSession : has
  User |o--o| Employee : account
  Employee ||--o{ EmployeeSpecialization : has
  Specialization ||--o{ EmployeeSpecialization : tagged
  Employee ||--o{ ProjectAssignment : assigned
  Project ||--o{ ProjectAssignment : has

  Employee {
    string fullName
    enum category
    decimal baseRate
    string rateUnit
    string position
    uuid managerUserId
    uuid userId UK
    bool isActive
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

  Service {
    string name
    enum type
    string billingUnit
    string workScope
    decimal unitPrice
    date validFrom
    date validTo
    uuid responsibleEmployeeId
    bool isActive
  }

  Package {
    string name
    decimal price
    date validFrom
    date validTo
    uuid responsibleEmployeeId
    bool isActive
  }

  PackageItem {
    enum source
    string name
    string workScope
    decimal quantity
    decimal unitPrice
  }

  ProjectAssignment {
    decimal rateSnapshot
    string rateUnitSnapshot
  }
```

## Модули

| Модуль | Таблицы | Назначение |
|--------|---------|------------|
| Доступ | `users` | Учётки CRM + роли |
| Клиенты/проекты | `clients`, `projects` | Клиент → проекты |
| Каталог | `services`, `packages`, `package_items` | Справочники; архив через `is_active` |
| Продажи | `project_services`, `project_packages` | Снапшоты договорных цен |
| Команда | `employees`, `specializations`, `employee_specializations`, `project_assignments` | Исполнители без аккаунтов; снимок ставки в назначении |
| Документы / отчётность / финансы | см. фундамент | Без изменений в этом этапе |

## Инварианты справочников

1. **User ≠ Employee** — исполнитель не получает аккаунт CRM.
2. Изменение `services.unit_price` / `packages.price` / `employees.base_rate` не меняет уже сохранённые снимки в `project_services`, `project_packages`, `project_assignments.rate_snapshot`.
3. Позиция пакета `MANUAL` не создаёт запись в `services`.
4. Позиция `CATALOG` хранит локальные `name` / `work_scope` / `unit_price`, независимые от исходной услуги.
5. Цена пакета (`packages.price`) ≠ ориентировочная сумма позиций (`estimatedItemsTotal`).
6. Архив = `is_active = false`; физическое удаление не используется.
7. Проверка инварианта #2: `npm run test:e2e` (тест `price-snapshots`).
