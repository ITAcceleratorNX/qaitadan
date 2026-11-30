-- ТЗ №1, миграция 3 «references», и ТЗ №2: направления роли (§8.1 плана, PR-2a).
--   * направления агентства: их правила — данные, а не код (ADR-4);
--   * единицы работ, роли в проекте, причины отказа и непродления, шкала сложности;
--   * курсы валют к тенге;
--   * направления, в которых действует роль пользователя (№28).
--
-- Значения, без которых система не работает, добавляет миграция, а не seed (ADR-10).
-- Названия, цвета, префиксы и причины можно изменить через API, коды — нет.
-- Порядок по умолчанию — 1000: новая запись встаёт в конец списка.
--
-- squawk-ignore-file require-concurrent-index-creation
-- Все индексы создаются на новых таблицах.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

CREATE TYPE "TeamAssignmentMode" AS ENUM ('OPERATIONS_DIRECTOR', 'TEAM_LEADS');

CREATE TYPE "ExchangeRateSource" AS ENUM ('MANUAL', 'NBRK');

-- ─── Простые справочники ────────────────────────────────────────────────────

CREATE TABLE "project_roles" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_roles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_project_roles_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$')
);

CREATE UNIQUE INDEX "uq_project_roles_code" ON "project_roles"("code");
CREATE UNIQUE INDEX "uq_project_roles_name" ON "project_roles"("name");

INSERT INTO "project_roles" ("id", "code", "name", "sort_order", "updated_at") VALUES
    (gen_random_uuid(), 'OPERATIONS_MARKETER', 'Операционный маркетолог', 10, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TEAM_LEAD', 'Тимлид', 20, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TARGETOLOGIST', 'Таргетолог', 30, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'SMM', 'SMM-специалист', 40, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'DESIGNER', 'Дизайнер', 50, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'VIDEOGRAPHER', 'Видеограф', 60, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'VIDEO_EDITOR', 'Монтажёр', 70, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'WEB_DEVELOPER', 'Сайтолог', 80, CURRENT_TIMESTAMP);

CREATE TABLE "work_units" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_units_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_work_units_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$')
);

CREATE UNIQUE INDEX "uq_work_units_code" ON "work_units"("code");
CREATE UNIQUE INDEX "uq_work_units_name" ON "work_units"("name");

INSERT INTO "work_units" ("id", "code", "name", "sort_order", "updated_at") VALUES
    (gen_random_uuid(), 'POST', 'Пост', 10, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'REELS', 'Reels', 20, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'STORY', 'Сторис', 30, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'CREATIVE', 'Креатив', 40, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'AD_CAMPAIGN', 'Рекламная кампания', 50, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'SHOOTING_DAY', 'Съёмочный день', 60, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'MANAGEMENT_MONTH', 'Месяц ведения', 70, CURRENT_TIMESTAMP);

-- Причина отказа обязательна, поэтому список не может быть пустым. Опер. директор его дополнит
CREATE TABLE "deal_loss_reasons" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deal_loss_reasons_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_deal_loss_reasons_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$')
);

CREATE UNIQUE INDEX "uq_deal_loss_reasons_code" ON "deal_loss_reasons"("code");
CREATE UNIQUE INDEX "uq_deal_loss_reasons_name" ON "deal_loss_reasons"("name");

INSERT INTO "deal_loss_reasons" ("id", "code", "name", "sort_order", "updated_at") VALUES
    (gen_random_uuid(), 'TOO_EXPENSIVE', 'Дорого', 10, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'NO_BUDGET', 'Нет бюджета', 20, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'COMPETITOR', 'Выбрал другого подрядчика', 30, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'NO_RESPONSE', 'Перестал отвечать', 40, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'POSTPONED', 'Отложил решение', 50, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'NOT_TARGET', 'Нецелевая заявка', 60, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'OTHER', 'Другое', 70, CURRENT_TIMESTAMP);

CREATE TABLE "prolongation_refusal_reasons" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "prolongation_refusal_reasons_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_prolongation_refusal_reasons_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$')
);

CREATE UNIQUE INDEX "uq_prolongation_refusal_reasons_code" ON "prolongation_refusal_reasons"("code");
CREATE UNIQUE INDEX "uq_prolongation_refusal_reasons_name" ON "prolongation_refusal_reasons"("name");

INSERT INTO "prolongation_refusal_reasons" ("id", "code", "name", "sort_order", "updated_at") VALUES
    (gen_random_uuid(), 'RESULTS', 'Не устроил результат', 10, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOO_EXPENSIVE', 'Дорого', 20, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'NO_BUDGET', 'Нет бюджета', 30, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'COMPETITOR', 'Ушёл к другому подрядчику', 40, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'IN_HOUSE', 'Нанял своих специалистов', 50, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'BUSINESS_CLOSED', 'Закрыл проект или бизнес', 60, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'OTHER', 'Другое', 70, CURRENT_TIMESTAMP);

-- ─── Направления и шкала сложности ──────────────────────────────────────────

CREATE TABLE "directions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "color" VARCHAR(7) NOT NULL,
    "contract_number_prefix" VARCHAR(10) NOT NULL,
    "requires_strategy_session" BOOLEAN NOT NULL,
    "team_assignment_mode" "TeamAssignmentMode" NOT NULL,
    "prolongation_owner_project_role_id" UUID NOT NULL,
    "prolongation_lead_days" INTEGER NOT NULL DEFAULT 5,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "directions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_directions_prolongation_owner_project_role_id" FOREIGN KEY ("prolongation_owner_project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ck_directions_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$'),
    CONSTRAINT "ck_directions_color" CHECK ("color" ~ '^#[0-9A-F]{6}$'),
    CONSTRAINT "ck_directions_contract_number_prefix" CHECK ("contract_number_prefix" ~ '^[A-Z][A-Z0-9]{1,9}$'),
    CONSTRAINT "ck_directions_prolongation_lead_days" CHECK ("prolongation_lead_days" BETWEEN 1 AND 60)
);

CREATE UNIQUE INDEX "uq_directions_code" ON "directions"("code");
CREATE UNIQUE INDEX "uq_directions_name" ON "directions"("name");
CREATE UNIQUE INDEX "uq_directions_contract_number_prefix" ON "directions"("contract_number_prefix");
CREATE INDEX "ix_directions_prolongation_owner_project_role_id" ON "directions"("prolongation_owner_project_role_id");

INSERT INTO "directions" (
    "id", "code", "name", "sort_order", "color", "contract_number_prefix",
    "requires_strategy_session", "team_assignment_mode",
    "prolongation_owner_project_role_id", "updated_at"
)
SELECT gen_random_uuid(), d.code, d.name, d.sort_order, d.color, d.prefix,
       d.strategy_session, d.team_mode::"TeamAssignmentMode", r."id", CURRENT_TIMESTAMP
FROM (VALUES
    ('QAITADAN', 'Qaitadan', 10, '#1F7A5C', 'QTD', true, 'OPERATIONS_DIRECTOR', 'OPERATIONS_MARKETER'),
    ('ADWAVE', 'Adwave', 20, '#2563EB', 'ADW', false, 'TEAM_LEADS', 'TEAM_LEAD')
) AS d(code, name, sort_order, color, prefix, strategy_session, team_mode, owner_role)
JOIN "project_roles" r ON r."code" = d.owner_role;

CREATE TABLE "project_complexity_levels" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "level" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "criteria" VARCHAR(1000),
    "coefficient" DECIMAL(7,4),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_complexity_levels_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_project_complexity_levels_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ck_complexity_level_range" CHECK ("level" BETWEEN 1 AND 5),
    CONSTRAINT "ck_complexity_coefficient_positive" CHECK ("coefficient" > 0)
);

CREATE UNIQUE INDEX "uq_complexity_direction_level" ON "project_complexity_levels"("direction_id", "level");

-- Те же названия получает новое направление: domain/complexity-scale.ts
INSERT INTO "project_complexity_levels" ("id", "direction_id", "level", "name", "updated_at")
SELECT gen_random_uuid(), d."id", s.level, s.name, CURRENT_TIMESTAMP
FROM "directions" d
CROSS JOIN (VALUES
    (1, 'Очень простой'),
    (2, 'Простой'),
    (3, 'Средний'),
    (4, 'Сложный'),
    (5, 'Очень сложный')
) AS s(level, name);

-- ─── Курсы валют ────────────────────────────────────────────────────────────

CREATE TABLE "exchange_rates" (
    "id" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "rate_date" DATE NOT NULL,
    "rate_to_kzt" DECIMAL(18,6) NOT NULL,
    "source" "ExchangeRateSource" NOT NULL DEFAULT 'MANUAL',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_exchange_rates_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ck_exchange_rates_currency" CHECK ("currency" ~ '^[A-Z]{3}$' AND "currency" <> 'KZT'),
    CONSTRAINT "ck_exchange_rates_rate_positive" CHECK ("rate_to_kzt" > 0)
);

CREATE INDEX "ix_exchange_rates_created_by_id" ON "exchange_rates"("created_by_id");
CREATE UNIQUE INDEX "uq_exchange_rates_currency_rate_date" ON "exchange_rates"("currency", "rate_date");

-- ─── Направления роли (ТЗ №2, №28) ──────────────────────────────────────────

CREATE TABLE "user_role_directions" (
    "user_id" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "direction_id" UUID NOT NULL,

    CONSTRAINT "user_role_directions_pkey" PRIMARY KEY ("user_id","role","direction_id"),
    CONSTRAINT "fk_user_role_directions_user_role" FOREIGN KEY ("user_id", "role") REFERENCES "user_roles"("user_id", "role") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_user_role_directions_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_user_role_directions_direction_id" ON "user_role_directions"("direction_id");

-- Уже выданные роли получают все направления, чтобы права не изменились. Остальным
-- ролям направления не нужны: они работают со всеми или закрыты
INSERT INTO "user_role_directions" ("user_id", "role", "direction_id")
SELECT ur."user_id", ur."role", d."id"
FROM "user_roles" ur
CROSS JOIN "directions" d
WHERE ur."role" IN ('SALES_HEAD', 'TEAM_LEAD', 'OPERATIONS_MARKETER', 'PERFORMER');
