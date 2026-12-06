-- Схема Qaitadan CRM с нуля: одна базовая миграция вместо цепочки ТЗ №1 и №2.
-- Система не развёрнута и данных нет (§8 плана), поэтому цепочку собрали заново
-- (решение тимлида №35, docs/migrations.md). Схема совпадает с прежней цепочкой.
--
-- Порядок: расширения, таблицы и индексы из schema.prisma, затем то, чего Prisma не
-- описывает (функции, CHECK и EXCLUDE, частичные индексы, триггеры), и справочные значения.
--
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid, prefer-identity, ban-char-field, prefer-bigint-over-smallint
-- Таблицы создаются в этой же миграции и пусты: блокировки и проверки строк не ждут.
-- SERIAL, CHAR(3) и SMALLINT — как в schema.prisma: номера, коды валют (§5.1) и год 1900–9999.

SET lock_timeout = '5s';
SET statement_timeout = '120s';

-- btree_gist нужен EXCLUDE-ограничениям, pg_trgm — поиску по названиям
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;


-- CreateEnum
CREATE TYPE "RoleDirectionMode" AS ENUM ('ALL', 'FIXED', 'ON_ASSIGNMENT');

-- CreateEnum
CREATE TYPE "AccessScope" AS ENUM ('ALL', 'RESPONSIBLE', 'TEAM', 'ASSIGNED', 'PARTICIPANT', 'SELF');

-- CreateEnum
CREATE TYPE "SessionRevokeReason" AS ENUM ('LOGOUT', 'LOGOUT_ALL', 'PASSWORD_CHANGED', 'PASSWORD_RESET', 'USER_DEACTIVATED', 'PRIVILEGED_ROLE_GRANTED', 'TOKEN_REUSE');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('LAUNCH', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'TERMINATED');

-- CreateEnum
CREATE TYPE "ProjectPeriodStatus" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ProlongationResult" AS ENUM ('PENDING', 'EXTENDED', 'NOT_EXTENDED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "AssignmentStage" AS ENUM ('PRELIMINARY', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "AssignmentEndReason" AS ENUM ('COMPLETED', 'REPLACED', 'REMOVED', 'CONVERTED');

-- CreateEnum
CREATE TYPE "ClientType" AS ENUM ('LEGAL_ENTITY', 'SOLE_PROPRIETOR', 'INDIVIDUAL');

-- CreateEnum
CREATE TYPE "ClientConsentBasis" AS ENUM ('CONTRACT', 'WRITTEN', 'OTHER');

-- CreateEnum
CREATE TYPE "DealStage" AS ENUM ('NEW_LEAD', 'QUALIFICATION', 'FIRST_CALL', 'PROJECT_CALCULATION', 'INDIVIDUAL_PROPOSAL', 'SECOND_CALL', 'FINAL_PROPOSAL', 'CONTRACT_APPROVAL', 'CONTRACT_SIGNED');

-- CreateEnum
CREATE TYPE "DealStatus" AS ENUM ('OPEN', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "ProposalKind" AS ENUM ('CALCULATION', 'INDIVIDUAL', 'FINAL');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ProposalItemSource" AS ENUM ('SERVICE', 'PACKAGE', 'MANUAL');

-- CreateEnum
CREATE TYPE "ServiceType" AS ENUM ('MONTHLY', 'ONE_TIME');

-- CreateEnum
CREATE TYPE "PackageItemSource" AS ENUM ('CATALOG', 'MANUAL');

-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('DRAFT', 'ON_APPROVAL', 'SIGNED', 'COMPLETED', 'TERMINATED');

-- CreateEnum
CREATE TYPE "ContractKind" AS ENUM ('CONTRACT', 'APPENDIX');

-- CreateEnum
CREATE TYPE "ContractVersionStatus" AS ENUM ('DRAFT', 'ON_APPROVAL', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ContractItemSource" AS ENUM ('SERVICE', 'PACKAGE', 'MANUAL');

-- CreateEnum
CREATE TYPE "ContractApprovalDecision" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PeriodUnit" AS ENUM ('MONTH', 'DAY');

-- CreateEnum
CREATE TYPE "DocumentCounterKind" AS ENUM ('CONTRACT');

-- CreateEnum
CREATE TYPE "EmployeeCategory" AS ENUM ('STAFF', 'FREELANCER');

-- CreateEnum
CREATE TYPE "TeamAssignmentMode" AS ENUM ('OPERATIONS_DIRECTOR', 'TEAM_LEADS');

-- CreateEnum
CREATE TYPE "ExchangeRateSource" AS ENUM ('MANUAL', 'NBRK');

-- CreateEnum
CREATE TYPE "EmployeeConsentBasis" AS ENUM ('EMPLOYMENT_CONTRACT', 'SERVICE_CONTRACT', 'WRITTEN', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentScheme" AS ENUM ('FIXED', 'PER_PROJECT', 'FIXED_PLUS_PER_PROJECT', 'PER_UNIT', 'MANUAL');

-- CreateEnum
CREATE TYPE "CapacityMetric" AS ENUM ('MAX_ACTIVE_PROJECTS', 'UNITS_PER_MONTH');

-- CreateEnum
CREATE TYPE "PeriodStatus" AS ENUM ('OPEN', 'PENDING_CONFIRMATION', 'CONFIRMED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AccrualKind" AS ENUM ('SALARY', 'PROJECT_RATE', 'PER_UNIT', 'BONUS', 'MANUAL', 'REVERSAL');

-- CreateEnum
CREATE TYPE "AccrualStatus" AS ENUM ('DRAFT', 'APPROVED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'STATUS_CHANGE', 'LOGIN', 'LOGIN_FAILED', 'LOGOUT', 'SESSION_REUSE_DETECTED', 'PASSWORD_CHANGE', 'PASSWORD_RESET');

-- CreateEnum
CREATE TYPE "TaskType" AS ENUM ('GENERAL', 'PROLONGATION_REPORT', 'PROLONGATION_CALL', 'STRATEGY_SESSION');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'ON_REVIEW', 'REWORK', 'ACCEPTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('MEETING', 'CALL', 'STRATEGY_SESSION', 'REPORT_CALL', 'OTHER');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('PLANNED', 'CONFIRMED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChannelProvider" AS ENUM ('TELEGRAM', 'WHATSAPP', 'OTHER');

-- CreateEnum
CREATE TYPE "FinancialParameterStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50),
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "direction_mode" "RoleDirectionMode" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_grants" (
    "role_id" UUID NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "resource" VARCHAR(50) NOT NULL,
    "level" VARCHAR(50) NOT NULL,
    "scope" "AccessScope" NOT NULL,

    CONSTRAINT "role_grants_pkey" PRIMARY KEY ("role_id","resource","scope")
);

-- CreateTable
CREATE TABLE "role_directions" (
    "role_id" UUID NOT NULL,
    "direction_mode" "RoleDirectionMode" NOT NULL DEFAULT 'FIXED',
    "direction_id" UUID NOT NULL,

    CONSTRAINT "role_directions_pkey" PRIMARY KEY ("role_id","direction_id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "temporary_password_expires_at" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "granted_by_id" UUID,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role_id")
);

-- CreateTable
CREATE TABLE "user_role_directions" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,

    CONSTRAINT "user_role_directions_pkey" PRIMARY KEY ("user_id","role_id","direction_id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "previous_token_hash" VARCHAR(64),
    "rotated_at" TIMESTAMPTZ(3),
    "ip" VARCHAR(45),
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_reason" "SessionRevokeReason",

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_throttles" (
    "key" VARCHAR(100) NOT NULL,
    "attempts" INTEGER NOT NULL,
    "blocked_until" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "auth_throttles_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "type" "ClientType" NOT NULL DEFAULT 'LEGAL_ENTITY',
    "legal_name" VARCHAR(300),
    "bin_iin" VARCHAR(12),
    "requisites" JSONB,
    "notes" VARCHAR(2000),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_contacts" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "full_name" VARCHAR(200) NOT NULL,
    "position" VARCHAR(100),
    "phone" VARCHAR(50),
    "email" VARCHAR(254),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "consent_given_on" DATE,
    "consent_basis" "ClientConsentBasis",
    "consent_document_ref" VARCHAR(300),
    "anonymized_at" TIMESTAMPTZ(3),
    "anonymized_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "client_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deals" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "client_id" UUID NOT NULL,
    "contact_id" UUID,
    "responsible_user_id" UUID NOT NULL,
    "direction_id" UUID,
    "stage" "DealStage" NOT NULL DEFAULT 'NEW_LEAD',
    "status" "DealStatus" NOT NULL DEFAULT 'OPEN',
    "amount" DECIMAL(14,2),
    "expected_close_on" DATE,
    "lost_reason_id" UUID,
    "lost_comment" VARCHAR(2000),
    "lost_at" TIMESTAMPTZ(3),
    "won_at" TIMESTAMPTZ(3),
    "approved_proposal_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_stage_history" (
    "id" BIGSERIAL NOT NULL,
    "deal_id" UUID NOT NULL,
    "from_stage" "DealStage",
    "to_stage" "DealStage" NOT NULL,
    "from_status" "DealStatus",
    "to_status" "DealStatus" NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "comment" VARCHAR(2000),

    CONSTRAINT "deal_stage_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proposals" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "kind" "ProposalKind" NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" CHAR(3) NOT NULL DEFAULT 'KZT',
    "fx_rate" DECIMAL(18,6),
    "fx_rate_date" DATE,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valid_until" DATE,
    "locked_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "approved_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proposal_items" (
    "id" UUID NOT NULL,
    "proposal_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "source" "ProposalItemSource" NOT NULL,
    "service_id" UUID,
    "package_id" UUID,
    "parent_item_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "billing_type" "ServiceType" NOT NULL,
    "work_unit_id" UUID,
    "volume" DECIMAL(12,3),
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "total_price" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "proposal_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "contract_id" UUID,
    "responsible_user_id" UUID,
    "complexity_level_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "code" VARCHAR(50),
    "description" VARCHAR(2000),
    "status" "ProjectStatus" NOT NULL DEFAULT 'LAUNCH',
    "start_date" DATE,
    "end_date" DATE,
    "handed_over_at" TIMESTAMPTZ(3),
    "launched_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "code" VARCHAR(50),
    "description" VARCHAR(2000),
    "type" "ServiceType" NOT NULL DEFAULT 'MONTHLY',
    "billing_unit" VARCHAR(50) NOT NULL DEFAULT 'месяц',
    "work_scope" VARCHAR(500),
    "unit_price" DECIMAL(14,2) NOT NULL,
    "direction_id" UUID,
    "work_unit_id" UUID,
    "base_volume" DECIMAL(12,3),
    "valid_from" DATE,
    "valid_to" DATE,
    "responsible_employee_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "packages" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "code" VARCHAR(50),
    "description" VARCHAR(2000),
    "price" DECIMAL(14,2) NOT NULL,
    "direction_id" UUID,
    "valid_from" DATE,
    "valid_to" DATE,
    "responsible_employee_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package_items" (
    "id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "source" "PackageItemSource" NOT NULL DEFAULT 'CATALOG',
    "service_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "work_scope" VARCHAR(500),
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "work_unit_id" UUID,
    "volume" DECIMAL(12,3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "package_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_scope_items" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "project_period_id" UUID NOT NULL,
    "contract_version_id" UUID,
    "contract_item_id" UUID,
    "service_id" UUID,
    "package_id" UUID,
    "work_unit_id" UUID,
    "name_snapshot" VARCHAR(200) NOT NULL,
    "billing_type" "ServiceType" NOT NULL,
    "planned_volume" DECIMAL(12,3),
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "total_price" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_scope_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contracts" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "kind" "ContractKind" NOT NULL DEFAULT 'CONTRACT',
    "parent_contract_id" UUID,
    "appendix_no" INTEGER,
    "number" VARCHAR(100) NOT NULL,
    "title" VARCHAR(200),
    "status" "ContractStatus" NOT NULL DEFAULT 'DRAFT',
    "current_version_id" UUID,
    "signed_by_id" UUID,
    "signed_on" DATE,
    "signed_document_url" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_versions" (
    "id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "status" "ContractVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "source_proposal_id" UUID,
    "currency" CHAR(3) NOT NULL DEFAULT 'KZT',
    "fx_rate" DECIMAL(18,6),
    "fx_rate_date" DATE,
    "amount" DECIMAL(14,2) NOT NULL,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "starts_on" DATE,
    "ends_on" DATE,
    "period_length" INTEGER,
    "period_unit" "PeriodUnit",
    "external_url" VARCHAR(2000),
    "locked_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contract_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_items" (
    "id" UUID NOT NULL,
    "contract_version_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "source" "ContractItemSource" NOT NULL,
    "service_id" UUID,
    "package_id" UUID,
    "parent_item_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "billing_type" "ServiceType" NOT NULL,
    "work_unit_id" UUID,
    "volume" DECIMAL(12,3),
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "total_price" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "contract_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_approvals" (
    "id" UUID NOT NULL,
    "contract_version_id" UUID NOT NULL,
    "approver_user_id" UUID NOT NULL,
    "approver_role_id" UUID NOT NULL,
    "approver_role_name" VARCHAR(100) NOT NULL,
    "decision" "ContractApprovalDecision" NOT NULL,
    "comment" VARCHAR(2000),
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_counters" (
    "direction_id" UUID NOT NULL,
    "kind" "DocumentCounterKind" NOT NULL DEFAULT 'CONTRACT',
    "year" SMALLINT NOT NULL,
    "last_value" INTEGER NOT NULL,

    CONSTRAINT "document_counters_pkey" PRIMARY KEY ("direction_id","kind","year")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(2000),
    "mime_type" VARCHAR(100),
    "size_bytes" INTEGER,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "client_id" UUID,
    "project_id" UUID,
    "contract_id" UUID,
    "deal_id" UUID,
    "contract_version_id" UUID,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

    CONSTRAINT "directions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_roles" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "specialization_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_units" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_loss_reasons" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deal_loss_reasons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prolongation_refusal_reasons" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 1000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "prolongation_refusal_reasons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_complexity_levels" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "level" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "criteria" VARCHAR(1000),
    "coefficient" DECIMAL(7,4),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_complexity_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exchange_rates" (
    "id" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "rate_date" DATE NOT NULL,
    "rate_to_kzt" DECIMAL(18,6) NOT NULL,
    "source" "ExchangeRateSource" NOT NULL DEFAULT 'MANUAL',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "specializations" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50),
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "specializations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "full_name" VARCHAR(200) NOT NULL,
    "category" "EmployeeCategory" NOT NULL DEFAULT 'STAFF',
    "is_organization" BOOLEAN NOT NULL DEFAULT false,
    "position" VARCHAR(100),
    "email" VARCHAR(254),
    "phone" VARCHAR(50),
    "manager_user_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" VARCHAR(2000),
    "consent_given_on" DATE,
    "consent_basis" "EmployeeConsentBasis",
    "consent_document_ref" VARCHAR(300),
    "anonymized_at" TIMESTAMPTZ(3),
    "anonymized_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_directions" (
    "employee_id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,

    CONSTRAINT "employee_directions_pkey" PRIMARY KEY ("employee_id","direction_id")
);

-- CreateTable
CREATE TABLE "employee_specializations" (
    "employee_id" UUID NOT NULL,
    "specialization_id" UUID NOT NULL,

    CONSTRAINT "employee_specializations_pkey" PRIMARY KEY ("employee_id","specialization_id")
);

-- CreateTable
CREATE TABLE "payment_terms" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "assignment_id" UUID,
    "scheme" "PaymentScheme" NOT NULL,
    "fixed_amount" DECIMAL(14,2),
    "per_project_amount" DECIMAL(14,2),
    "unit_rate" DECIMAL(14,2),
    "work_unit_id" UUID,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'KZT',
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "comment" VARCHAR(500),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_term_tiers" (
    "id" UUID NOT NULL,
    "payment_term_id" UUID NOT NULL,
    "from_volume" DECIMAL(12,3) NOT NULL,
    "to_volume" DECIMAL(12,3),
    "rate" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "payment_term_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "capacity_norms" (
    "id" UUID NOT NULL,
    "project_role_id" UUID,
    "employee_id" UUID,
    "direction_id" UUID,
    "metric" "CapacityMetric" NOT NULL,
    "work_unit_id" UUID,
    "value" DECIMAL(12,3) NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "capacity_norms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_rate_cards" (
    "id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "direction_id" UUID,
    "base_salary" DECIMAL(14,2) NOT NULL,
    "planned_projects_per_person" DECIMAL(12,3) NOT NULL,
    "rate_per_project" DECIMAL(14,2) NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "role_rate_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_assignments" (
    "id" UUID NOT NULL,
    "project_id" UUID,
    "deal_id" UUID,
    "employee_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "stage" "AssignmentStage" NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "end_reason" "AssignmentEndReason",
    "replaced_by_assignment_id" UUID,
    "source_assignment_id" UUID,
    "assigned_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reporting_periods" (
    "project_period_id" UUID,
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "PeriodStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reporting_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "title" TEXT,
    "work_summary" TEXT,
    "metrics" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_confirmations" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "confirmed_by_id" UUID NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "comment" TEXT,

    CONSTRAINT "report_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accruals" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "project_id" UUID,
    "reporting_period_id" UUID,
    "project_period_id" UUID,
    "payment_term_id" UUID,
    "task_acceptance_id" UUID,
    "reverses_accrual_id" UUID,
    "payment_term_snapshot" JSONB,
    "kind" "AccrualKind" NOT NULL,
    "status" "AccrualStatus" NOT NULL DEFAULT 'DRAFT',
    "accrual_month" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "fx_rate" DECIMAL(18,6),
    "fx_rate_date" DATE,
    "amount_kzt" DECIMAL(14,2) NOT NULL,
    "idempotency_key" VARCHAR(300) NOT NULL,
    "comment" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "accruals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_schedule_items" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "due_date" DATE NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'KZT',
    "amount" DECIMAL(14,2) NOT NULL,
    "description" TEXT,
    "is_paid" BOOLEAN NOT NULL DEFAULT false,
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_schedule_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "period_id" UUID,
    "number" TEXT NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'KZT',
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "issued_at" DATE,
    "due_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "invoice_id" UUID,
    "period_id" UUID,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'KZT',
    "amount" DECIMAL(14,2) NOT NULL,
    "paid_at" DATE NOT NULL,
    "method" TEXT,
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" BIGSERIAL NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" UUID,
    "request_id" TEXT,
    "ip" VARCHAR(45),
    "action" "AuditAction" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "changes" JSONB,
    "reason" VARCHAR(500),

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_periods" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "seq_no" INTEGER NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "prolongation_due_on" DATE NOT NULL,
    "contract_version_id" UUID,
    "status" "ProjectPeriodStatus" NOT NULL DEFAULT 'PLANNED',
    "prolongation_result" "ProlongationResult" NOT NULL DEFAULT 'PENDING',
    "refusal_reason_id" UUID,
    "refusal_comment" VARCHAR(2000),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "previous_period_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_scope_item_assignments" (
    "scope_item_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "planned_volume" DECIMAL(12,3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_scope_item_assignments_pkey" PRIMARY KEY ("scope_item_id","assignment_id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "description" VARCHAR(4000),
    "type" "TaskType" NOT NULL DEFAULT 'GENERAL',
    "status" "TaskStatus" NOT NULL DEFAULT 'ASSIGNED',
    "deal_id" UUID,
    "project_id" UUID,
    "project_period_id" UUID,
    "scope_item_id" UUID,
    "assigner_user_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "assignee_employee_id" UUID NOT NULL,
    "due_at" TIMESTAMPTZ(3),
    "planned_volume" DECIMAL(14,3),
    "work_unit_id" UUID,
    "submitted_at" TIMESTAMPTZ(3),
    "accepted_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" VARCHAR(2000),
    "deleted_at" TIMESTAMPTZ(3),
    "deleted_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_status_history" (
    "seq_no" INTEGER NOT NULL,
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "from_status" "TaskStatus",
    "to_status" "TaskStatus" NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "comment" VARCHAR(2000),

    CONSTRAINT "task_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_acceptances" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "accepted_by_id" UUID NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_volume" DECIMAL(14,3) NOT NULL,
    "work_unit_id" UUID,
    "scope_item_id" UUID,
    "employee_id" UUID NOT NULL,
    "project_period_id" UUID,
    "comment" VARCHAR(2000),

    CONSTRAINT "task_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "id" UUID NOT NULL,
    "type" "EventType" NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'PLANNED',
    "deal_id" UUID,
    "project_id" UUID,
    "client_id" UUID NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "location_or_url" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "cancel_reason" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_participants" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "user_id" UUID,
    "employee_id" UUID,
    "contact_id" UUID,
    "client_id" UUID,

    CONSTRAINT "event_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_channels" (
    "id" UUID NOT NULL,
    "deal_id" UUID,
    "project_id" UUID,
    "provider" "ChannelProvider" NOT NULL,
    "external_id" VARCHAR(200),
    "url" VARCHAR(1000),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "communication_channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_parameter_sets" (
    "id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "direction_id" UUID,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "status" "FinancialParameterStatus" NOT NULL DEFAULT 'DRAFT',
    "planned_projects_count" INTEGER NOT NULL,
    "avg_agency_check" DECIMAL(14,2) NOT NULL,
    "tax_rate" DECIMAL(9,6) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "financial_parameter_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_expense_items" (
    "id" UUID NOT NULL,
    "parameter_set_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "employee_id" UUID,
    "monthly_amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "admin_expense_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "economics_calculations" (
    "line_count" INTEGER NOT NULL DEFAULT 0,
    "id" UUID NOT NULL,
    "proposal_id" UUID,
    "project_period_id" UUID,
    "parameter_set_id" UUID NOT NULL,
    "check_amount" DECIMAL(14,2) NOT NULL,
    "tax_rate" DECIMAL(9,6) NOT NULL,
    "planned_projects_count" INTEGER NOT NULL,
    "avg_agency_check" DECIMAL(14,2) NOT NULL,
    "planned_revenue" DECIMAL(14,2) NOT NULL,
    "admin_expenses_total" DECIMAL(14,2) NOT NULL,
    "fot_total" DECIMAL(14,2) NOT NULL,
    "tax_amount" DECIMAL(14,2) NOT NULL,
    "admin_share" DECIMAL(14,2) NOT NULL,
    "margin" DECIMAL(14,2) NOT NULL,
    "margin_pct" DECIMAL(18,10),
    "formula_version" VARCHAR(50) NOT NULL,
    "calculated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calculated_by_id" UUID NOT NULL,

    CONSTRAINT "economics_calculations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "economics_fot_lines" (
    "id" UUID NOT NULL,
    "calculation_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "employee_id" UUID,
    "participates" BOOLEAN NOT NULL,
    "salary" DECIMAL(14,2) NOT NULL,
    "planned_projects" DECIMAL(14,3) NOT NULL,
    "rate_per_project" DECIMAL(14,2) NOT NULL,
    "fixed_share" DECIMAL(24,10) NOT NULL,
    "line_total" DECIMAL(24,10) NOT NULL,

    CONSTRAINT "economics_fot_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "direction_id" UUID,
    "project_id" UUID,
    "category" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "fx_rate" DECIMAL(18,6),
    "fx_rate_date" DATE,
    "amount_kzt" DECIMAL(14,2) NOT NULL,
    "incurred_on" DATE NOT NULL,
    "description" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_roles_code" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_roles_name" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uq_roles_id_is_system" ON "roles"("id", "is_system");

-- CreateIndex
CREATE UNIQUE INDEX "uq_roles_id_direction_mode" ON "roles"("id", "direction_mode");

-- CreateIndex
CREATE INDEX "ix_role_grants_role" ON "role_grants"("role_id", "is_system");

-- CreateIndex
CREATE INDEX "ix_role_directions_role" ON "role_directions"("role_id", "direction_mode");

-- CreateIndex
CREATE INDEX "ix_role_directions_direction_id" ON "role_directions"("direction_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "ix_user_roles_role_id" ON "user_roles"("role_id");

-- CreateIndex
CREATE INDEX "ix_user_roles_granted_by_id" ON "user_roles"("granted_by_id");

-- CreateIndex
CREATE INDEX "ix_user_role_directions_direction_id" ON "user_role_directions"("direction_id");

-- CreateIndex
CREATE INDEX "ix_auth_sessions_user_id_revoked_at" ON "auth_sessions"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "ix_auth_sessions_expires_at" ON "auth_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "ix_auth_throttles_expires_at" ON "auth_throttles"("expires_at");

-- CreateIndex
CREATE INDEX "ix_clients_created_by_id" ON "clients"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_clients_updated_by_id" ON "clients"("updated_by_id");

-- CreateIndex
CREATE INDEX "ix_client_contacts_client_id" ON "client_contacts"("client_id");

-- CreateIndex
CREATE INDEX "ix_client_contacts_anonymized_by_id" ON "client_contacts"("anonymized_by_id");

-- CreateIndex
CREATE INDEX "ix_client_contacts_created_by_id" ON "client_contacts"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_client_contacts_updated_by_id" ON "client_contacts"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_client_contacts_id_client_id" ON "client_contacts"("id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deals_number" ON "deals"("number");

-- CreateIndex
CREATE INDEX "ix_deals_client_id" ON "deals"("client_id");

-- CreateIndex
CREATE INDEX "ix_deals_contact_client" ON "deals"("contact_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_deals_responsible_status" ON "deals"("responsible_user_id", "status");

-- CreateIndex
CREATE INDEX "ix_deals_direction_status" ON "deals"("direction_id", "status");

-- CreateIndex
CREATE INDEX "ix_deals_lost_reason_id" ON "deals"("lost_reason_id");

-- CreateIndex
CREATE INDEX "ix_deals_approved_proposal" ON "deals"("approved_proposal_id", "id");

-- CreateIndex
CREATE INDEX "ix_deals_created_by_id" ON "deals"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_deals_updated_by_id" ON "deals"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deals_id_direction_id" ON "deals"("id", "direction_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deals_id_client_id" ON "deals"("id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deals_project_context" ON "deals"("id", "direction_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_deal_stage_history_deal_id" ON "deal_stage_history"("deal_id", "id");

-- CreateIndex
CREATE INDEX "ix_deal_stage_history_changed_by_id" ON "deal_stage_history"("changed_by_id");

-- CreateIndex
CREATE INDEX "ix_proposals_approved_by_id" ON "proposals"("approved_by_id");

-- CreateIndex
CREATE INDEX "ix_proposals_created_by_id" ON "proposals"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_proposals_updated_by_id" ON "proposals"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_proposals_version" ON "proposals"("deal_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_proposals_id_deal_id" ON "proposals"("id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_proposal_items_service_id" ON "proposal_items"("service_id");

-- CreateIndex
CREATE INDEX "ix_proposal_items_package_id" ON "proposal_items"("package_id");

-- CreateIndex
CREATE INDEX "ix_proposal_items_work_unit_id" ON "proposal_items"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_proposal_items_parent" ON "proposal_items"("parent_item_id", "proposal_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_proposal_items_line_no" ON "proposal_items"("proposal_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_proposal_items_id_proposal_id" ON "proposal_items"("id", "proposal_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_projects_deal_id" ON "projects"("deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_code_key" ON "projects"("code");

-- CreateIndex
CREATE INDEX "ix_projects_deal_direction" ON "projects"("deal_id", "direction_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_projects_contract_deal" ON "projects"("contract_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_projects_direction_id" ON "projects"("direction_id");

-- CreateIndex
CREATE INDEX "ix_projects_responsible_id" ON "projects"("responsible_user_id");

-- CreateIndex
CREATE INDEX "ix_projects_complexity_direction" ON "projects"("complexity_level_id", "direction_id");

-- CreateIndex
CREATE INDEX "ix_projects_created_by_id" ON "projects"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_projects_updated_by_id" ON "projects"("updated_by_id");

-- CreateIndex
CREATE INDEX "projects_client_id_idx" ON "projects"("client_id");

-- CreateIndex
CREATE INDEX "projects_status_idx" ON "projects"("status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_projects_id_client" ON "projects"("id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_projects_id_deal_id" ON "projects"("id", "deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "services_code_key" ON "services"("code");

-- CreateIndex
CREATE INDEX "services_is_active_idx" ON "services"("is_active");

-- CreateIndex
CREATE INDEX "services_name_idx" ON "services"("name");

-- CreateIndex
CREATE INDEX "services_responsible_employee_id_idx" ON "services"("responsible_employee_id");

-- CreateIndex
CREATE INDEX "ix_services_direction_id" ON "services"("direction_id");

-- CreateIndex
CREATE INDEX "ix_services_work_unit_id" ON "services"("work_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "packages_code_key" ON "packages"("code");

-- CreateIndex
CREATE INDEX "packages_is_active_idx" ON "packages"("is_active");

-- CreateIndex
CREATE INDEX "packages_name_idx" ON "packages"("name");

-- CreateIndex
CREATE INDEX "packages_responsible_employee_id_idx" ON "packages"("responsible_employee_id");

-- CreateIndex
CREATE INDEX "ix_packages_direction_id" ON "packages"("direction_id");

-- CreateIndex
CREATE INDEX "package_items_package_id_idx" ON "package_items"("package_id");

-- CreateIndex
CREATE INDEX "ix_package_items_service_id" ON "package_items"("service_id");

-- CreateIndex
CREATE INDEX "ix_package_items_work_unit_id" ON "package_items"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_period_version" ON "project_scope_items"("project_period_id", "project_id", "contract_version_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_contract_item" ON "project_scope_items"("contract_item_id", "contract_version_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_project_id" ON "project_scope_items"("project_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_service_id" ON "project_scope_items"("service_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_package_id" ON "project_scope_items"("package_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_work_unit_id" ON "project_scope_items"("work_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_scope_items_id_period_id" ON "project_scope_items"("id", "project_period_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_scope_items_id_project_id" ON "project_scope_items"("id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contracts_number" ON "contracts"("number");

-- CreateIndex
CREATE INDEX "contracts_client_id_idx" ON "contracts"("client_id");

-- CreateIndex
CREATE INDEX "ix_contracts_deal_client" ON "contracts"("deal_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_contracts_parent_deal" ON "contracts"("parent_contract_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_contracts_current_version" ON "contracts"("current_version_id", "id");

-- CreateIndex
CREATE INDEX "ix_contracts_signed_by_id" ON "contracts"("signed_by_id");

-- CreateIndex
CREATE INDEX "ix_contracts_created_by_id" ON "contracts"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_contracts_updated_by_id" ON "contracts"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contracts_id_deal_id" ON "contracts"("id", "deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contracts_appendix_no" ON "contracts"("parent_contract_id", "appendix_no");

-- CreateIndex
CREATE INDEX "ix_contract_versions_contract_deal" ON "contract_versions"("contract_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_contract_versions_source_proposal" ON "contract_versions"("source_proposal_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_contract_versions_created_by_id" ON "contract_versions"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_contract_versions_updated_by_id" ON "contract_versions"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_versions_version" ON "contract_versions"("contract_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_versions_id_contract_id" ON "contract_versions"("id", "contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_versions_id_deal_id" ON "contract_versions"("id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_contract_items_service_id" ON "contract_items"("service_id");

-- CreateIndex
CREATE INDEX "ix_contract_items_package_id" ON "contract_items"("package_id");

-- CreateIndex
CREATE INDEX "ix_contract_items_work_unit_id" ON "contract_items"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_contract_items_parent" ON "contract_items"("parent_item_id", "contract_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_items_line_no" ON "contract_items"("contract_version_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_items_id_version_id" ON "contract_items"("id", "contract_version_id");

-- CreateIndex
CREATE INDEX "ix_contract_approvals_version_id" ON "contract_approvals"("contract_version_id", "created_at");

-- CreateIndex
CREATE INDEX "ix_contract_approvals_approver_id" ON "contract_approvals"("approver_user_id");

-- CreateIndex
CREATE INDEX "ix_contract_approvals_approver_role_id" ON "contract_approvals"("approver_role_id");

-- CreateIndex
CREATE INDEX "ix_documents_client_id" ON "documents"("client_id");

-- CreateIndex
CREATE INDEX "documents_project_id_idx" ON "documents"("project_id");

-- CreateIndex
CREATE INDEX "ix_documents_contract_id" ON "documents"("contract_id");

-- CreateIndex
CREATE INDEX "ix_documents_deal_id" ON "documents"("deal_id");

-- CreateIndex
CREATE INDEX "ix_documents_contract_version_id" ON "documents"("contract_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_directions_code" ON "directions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_directions_name" ON "directions"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uq_directions_contract_number_prefix" ON "directions"("contract_number_prefix");

-- CreateIndex
CREATE INDEX "ix_directions_prolongation_owner_project_role_id" ON "directions"("prolongation_owner_project_role_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_project_roles_code" ON "project_roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_project_roles_name" ON "project_roles"("name");

-- CreateIndex
CREATE INDEX "ix_project_roles_specialization_id" ON "project_roles"("specialization_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_work_units_code" ON "work_units"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_work_units_name" ON "work_units"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deal_loss_reasons_code" ON "deal_loss_reasons"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deal_loss_reasons_name" ON "deal_loss_reasons"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uq_prolongation_refusal_reasons_code" ON "prolongation_refusal_reasons"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_prolongation_refusal_reasons_name" ON "prolongation_refusal_reasons"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uq_complexity_direction_level" ON "project_complexity_levels"("direction_id", "level");

-- CreateIndex
CREATE UNIQUE INDEX "uq_complexity_id_direction_id" ON "project_complexity_levels"("id", "direction_id");

-- CreateIndex
CREATE INDEX "ix_exchange_rates_created_by_id" ON "exchange_rates"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_exchange_rates_currency_rate_date" ON "exchange_rates"("currency", "rate_date");

-- CreateIndex
CREATE UNIQUE INDEX "uq_specializations_code" ON "specializations"("code");

-- CreateIndex
CREATE UNIQUE INDEX "specializations_name_key" ON "specializations"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uq_employees_user_id" ON "employees"("user_id");

-- CreateIndex
CREATE INDEX "employees_is_active_idx" ON "employees"("is_active");

-- CreateIndex
CREATE INDEX "employees_category_idx" ON "employees"("category");

-- CreateIndex
CREATE INDEX "employees_full_name_idx" ON "employees"("full_name");

-- CreateIndex
CREATE INDEX "employees_manager_user_id_idx" ON "employees"("manager_user_id");

-- CreateIndex
CREATE INDEX "ix_employees_anonymized_by_id" ON "employees"("anonymized_by_id");

-- CreateIndex
CREATE INDEX "ix_employee_directions_direction_id" ON "employee_directions"("direction_id");

-- CreateIndex
CREATE INDEX "ix_employee_specializations_specialization_id" ON "employee_specializations"("specialization_id");

-- CreateIndex
CREATE INDEX "ix_payment_terms_employee_id_valid_from" ON "payment_terms"("employee_id", "valid_from");

-- CreateIndex
CREATE INDEX "ix_payment_terms_assignment_employee" ON "payment_terms"("assignment_id", "employee_id");

-- CreateIndex
CREATE INDEX "ix_payment_terms_work_unit_id" ON "payment_terms"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_payment_terms_created_by_id" ON "payment_terms"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_payment_terms_id_employee" ON "payment_terms"("id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_payment_term_tiers_from_volume" ON "payment_term_tiers"("payment_term_id", "from_volume");

-- CreateIndex
CREATE INDEX "ix_capacity_norms_project_role_id" ON "capacity_norms"("project_role_id");

-- CreateIndex
CREATE INDEX "ix_capacity_norms_employee_id" ON "capacity_norms"("employee_id");

-- CreateIndex
CREATE INDEX "ix_capacity_norms_direction_id" ON "capacity_norms"("direction_id");

-- CreateIndex
CREATE INDEX "ix_capacity_norms_work_unit_id" ON "capacity_norms"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_capacity_norms_created_by_id" ON "capacity_norms"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_role_rate_cards_project_role_id" ON "role_rate_cards"("project_role_id");

-- CreateIndex
CREATE INDEX "ix_role_rate_cards_direction_id" ON "role_rate_cards"("direction_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignments_replaced_by" ON "project_assignments"("replaced_by_assignment_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignments_source" ON "project_assignments"("source_assignment_id");

-- CreateIndex
CREATE INDEX "ix_assignments_project_employee_role" ON "project_assignments"("project_id", "employee_id", "project_role_id");

-- CreateIndex
CREATE INDEX "ix_assignments_deal_employee_role" ON "project_assignments"("deal_id", "employee_id", "project_role_id");

-- CreateIndex
CREATE INDEX "project_assignments_employee_id_idx" ON "project_assignments"("employee_id");

-- CreateIndex
CREATE INDEX "ix_assignments_role_id" ON "project_assignments"("project_role_id");

-- CreateIndex
CREATE INDEX "ix_assignments_source_context" ON "project_assignments"("source_assignment_id", "employee_id", "project_role_id");

-- CreateIndex
CREATE INDEX "ix_assignments_assigned_by_id" ON "project_assignments"("assigned_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_project_assignments_id_employee_id" ON "project_assignments"("id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignments_id_project_id" ON "project_assignments"("id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignments_source_context" ON "project_assignments"("id", "employee_id", "project_role_id");

-- CreateIndex
CREATE INDEX "ix_reporting_periods_project_period" ON "reporting_periods"("project_period_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "reporting_periods_project_id_year_month_key" ON "reporting_periods"("project_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "uq_reporting_periods_id_project" ON "reporting_periods"("id", "project_id");

-- CreateIndex
CREATE INDEX "reports_period_id_idx" ON "reports"("period_id");

-- CreateIndex
CREATE UNIQUE INDEX "report_confirmations_report_id_confirmed_by_id_key" ON "report_confirmations"("report_id", "confirmed_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_accruals_reversal" ON "accruals"("reverses_accrual_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_accruals_idempotency_key" ON "accruals"("idempotency_key");

-- CreateIndex
CREATE INDEX "ix_accruals_employee_month" ON "accruals"("employee_id", "accrual_month");

-- CreateIndex
CREATE INDEX "ix_accruals_project_month" ON "accruals"("project_id", "accrual_month");

-- CreateIndex
CREATE INDEX "ix_accruals_reporting_project" ON "accruals"("reporting_period_id", "project_id");

-- CreateIndex
CREATE INDEX "ix_accruals_period_project" ON "accruals"("project_period_id", "project_id");

-- CreateIndex
CREATE INDEX "ix_accruals_term_employee" ON "accruals"("payment_term_id", "employee_id");

-- CreateIndex
CREATE INDEX "ix_accruals_acceptance_employee" ON "accruals"("task_acceptance_id", "employee_id");

-- CreateIndex
CREATE INDEX "ix_accruals_creator" ON "accruals"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_accruals_approver" ON "accruals"("approved_by_id");

-- CreateIndex
CREATE INDEX "payment_schedule_items_project_id_idx" ON "payment_schedule_items"("project_id");

-- CreateIndex
CREATE INDEX "invoices_period_id_idx" ON "invoices"("period_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_project_id_number_key" ON "invoices"("project_id", "number");

-- CreateIndex
CREATE INDEX "payments_project_id_idx" ON "payments"("project_id");

-- CreateIndex
CREATE INDEX "payments_invoice_id_idx" ON "payments"("invoice_id");

-- CreateIndex
CREATE INDEX "ix_payments_reporting_period" ON "payments"("period_id");

-- CreateIndex
CREATE INDEX "ix_audit_log_entity" ON "audit_log"("entity_type", "entity_id", "occurred_at");

-- CreateIndex
CREATE INDEX "ix_audit_log_entity_type_id" ON "audit_log"("entity_type", "id");

-- CreateIndex
CREATE INDEX "ix_audit_log_actor" ON "audit_log"("actor_user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_periods_previous_id" ON "project_periods"("previous_period_id");

-- CreateIndex
CREATE INDEX "ix_periods_project_deal" ON "project_periods"("project_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_periods_contract_version_deal" ON "project_periods"("contract_version_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_periods_refusal_reason_id" ON "project_periods"("refusal_reason_id");

-- CreateIndex
CREATE INDEX "ix_periods_decided_by_id" ON "project_periods"("decided_by_id");

-- CreateIndex
CREATE INDEX "ix_periods_created_by_id" ON "project_periods"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_periods_updated_by_id" ON "project_periods"("updated_by_id");

-- CreateIndex
CREATE INDEX "ix_periods_previous_project" ON "project_periods"("previous_period_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_periods_project_seq" ON "project_periods"("project_id", "seq_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_periods_id_project_id" ON "project_periods"("id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_periods_id_project_version" ON "project_periods"("id", "project_id", "contract_version_id");

-- CreateIndex
CREATE INDEX "ix_scope_assignments_item_project" ON "project_scope_item_assignments"("scope_item_id", "project_id");

-- CreateIndex
CREATE INDEX "ix_scope_assignments_assignment_project" ON "project_scope_item_assignments"("assignment_id", "project_id");

-- CreateIndex
CREATE INDEX "ix_tasks_deal" ON "tasks"("deal_id");

-- CreateIndex
CREATE INDEX "ix_tasks_project" ON "tasks"("project_id");

-- CreateIndex
CREATE INDEX "ix_tasks_period_project" ON "tasks"("project_period_id", "project_id");

-- CreateIndex
CREATE INDEX "ix_tasks_scope_period" ON "tasks"("scope_item_id", "project_period_id");

-- CreateIndex
CREATE INDEX "ix_tasks_assigner" ON "tasks"("assigner_user_id");

-- CreateIndex
CREATE INDEX "ix_tasks_created_by" ON "tasks"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_tasks_updated_by" ON "tasks"("updated_by_id");

-- CreateIndex
CREATE INDEX "ix_tasks_deleted_by" ON "tasks"("deleted_by_id");

-- CreateIndex
CREATE INDEX "ix_tasks_assignee_status_due" ON "tasks"("assignee_employee_id", "status", "due_at");

-- CreateIndex
CREATE INDEX "ix_tasks_work_unit" ON "tasks"("work_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_tasks_id_assignee" ON "tasks"("id", "assignee_employee_id");

-- CreateIndex
CREATE INDEX "ix_task_history_task" ON "task_status_history"("task_id", "id");

-- CreateIndex
CREATE INDEX "ix_task_history_actor" ON "task_status_history"("changed_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_task_history_sequence" ON "task_status_history"("task_id", "seq_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_task_acceptances_task" ON "task_acceptances"("task_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_actor" ON "task_acceptances"("accepted_by_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_unit" ON "task_acceptances"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_employee" ON "task_acceptances"("employee_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_scope_employee" ON "task_acceptances"("scope_item_id", "employee_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_period" ON "task_acceptances"("project_period_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_task_acceptances_task_employee" ON "task_acceptances"("task_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_task_acceptances_id_employee" ON "task_acceptances"("id", "employee_id");

-- CreateIndex
CREATE INDEX "ix_events_approved_by" ON "events"("approved_by_id");

-- CreateIndex
CREATE INDEX "ix_events_project_client" ON "events"("project_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_events_deal_client" ON "events"("deal_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_events_client" ON "events"("client_id");

-- CreateIndex
CREATE INDEX "ix_events_created_by" ON "events"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_events_updated_by" ON "events"("updated_by_id");

-- CreateIndex
CREATE INDEX "ix_events_starts_at" ON "events"("starts_at", "id");

-- CreateIndex
CREATE INDEX "ix_events_ends_at" ON "events"("ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_events_id_client" ON "events"("id", "client_id");

-- CreateIndex
CREATE INDEX "ix_event_participants_event_client" ON "event_participants"("event_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_event_participants_user" ON "event_participants"("user_id");

-- CreateIndex
CREATE INDEX "ix_event_participants_employee" ON "event_participants"("employee_id");

-- CreateIndex
CREATE INDEX "ix_event_participants_contact_client" ON "event_participants"("contact_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_event_participants_user" ON "event_participants"("event_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_event_participants_employee" ON "event_participants"("event_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_event_participants_contact" ON "event_participants"("event_id", "contact_id");

-- CreateIndex
CREATE INDEX "ix_channels_created_by" ON "communication_channels"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_channels_updated_by" ON "communication_channels"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_channels_project_provider" ON "communication_channels"("project_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "uq_channels_deal_provider" ON "communication_channels"("deal_id", "provider");

-- CreateIndex
CREATE INDEX "ix_fin_params_direction" ON "financial_parameter_sets"("direction_id");

-- CreateIndex
CREATE INDEX "ix_fin_params_creator" ON "financial_parameter_sets"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_fin_params_approver" ON "financial_parameter_sets"("approved_by_id");

-- CreateIndex
CREATE INDEX "ix_admin_expenses_parameters" ON "admin_expense_items"("parameter_set_id");

-- CreateIndex
CREATE INDEX "ix_admin_expenses_employee" ON "admin_expense_items"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_economics_proposal" ON "economics_calculations"("proposal_id");

-- CreateIndex
CREATE INDEX "ix_economics_project_period" ON "economics_calculations"("project_period_id");

-- CreateIndex
CREATE INDEX "ix_economics_parameters" ON "economics_calculations"("parameter_set_id");

-- CreateIndex
CREATE INDEX "ix_economics_actor" ON "economics_calculations"("calculated_by_id");

-- CreateIndex
CREATE INDEX "ix_economics_lines_calculation" ON "economics_fot_lines"("calculation_id");

-- CreateIndex
CREATE INDEX "ix_economics_lines_role" ON "economics_fot_lines"("project_role_id");

-- CreateIndex
CREATE INDEX "ix_economics_lines_employee" ON "economics_fot_lines"("employee_id");

-- CreateIndex
CREATE INDEX "ix_expenses_direction" ON "expenses"("direction_id");

-- CreateIndex
CREATE INDEX "ix_expenses_project" ON "expenses"("project_id");

-- CreateIndex
CREATE INDEX "ix_expenses_actor" ON "expenses"("created_by_id");

-- AddForeignKey
ALTER TABLE "role_grants" ADD CONSTRAINT "fk_role_grants_role" FOREIGN KEY ("role_id", "is_system") REFERENCES "roles"("id", "is_system") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "role_directions" ADD CONSTRAINT "fk_role_directions_role" FOREIGN KEY ("role_id", "direction_mode") REFERENCES "roles"("id", "direction_mode") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "role_directions" ADD CONSTRAINT "fk_role_directions_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "fk_user_roles_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "fk_user_roles_role_id" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "fk_user_roles_granted_by_id" FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_directions" ADD CONSTRAINT "fk_user_role_directions_user_role" FOREIGN KEY ("user_id", "role_id") REFERENCES "user_roles"("user_id", "role_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_directions" ADD CONSTRAINT "fk_user_role_directions_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "fk_auth_sessions_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "fk_clients_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "fk_client_contacts_client_id" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "fk_client_contacts_anonymized_by_id" FOREIGN KEY ("anonymized_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "fk_client_contacts_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "fk_client_contacts_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_client_id" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_contact_client" FOREIGN KEY ("contact_id", "client_id") REFERENCES "client_contacts"("id", "client_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_responsible_user_id" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_lost_reason_id" FOREIGN KEY ("lost_reason_id") REFERENCES "deal_loss_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_approved_proposal" FOREIGN KEY ("approved_proposal_id", "id") REFERENCES "proposals"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_stage_history" ADD CONSTRAINT "fk_deal_stage_history_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_stage_history" ADD CONSTRAINT "fk_deal_stage_history_changed_by_id" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "fk_proposals_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "fk_proposals_approved_by_id" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "fk_proposals_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "fk_proposals_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_proposal_id" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_service_id" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_package_id" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_parent" FOREIGN KEY ("parent_item_id", "proposal_id") REFERENCES "proposal_items"("id", "proposal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_deal_direction" FOREIGN KEY ("deal_id", "direction_id", "client_id") REFERENCES "deals"("id", "direction_id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_contract_deal" FOREIGN KEY ("contract_id", "deal_id") REFERENCES "contracts"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_responsible_id" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_complexity_direction" FOREIGN KEY ("complexity_level_id", "direction_id") REFERENCES "project_complexity_levels"("id", "direction_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "fk_services_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "fk_services_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_responsible_employee_id_fkey" FOREIGN KEY ("responsible_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "packages" ADD CONSTRAINT "fk_packages_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "packages" ADD CONSTRAINT "packages_responsible_employee_id_fkey" FOREIGN KEY ("responsible_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_items" ADD CONSTRAINT "package_items_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_items" ADD CONSTRAINT "fk_package_items_service_id" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_items" ADD CONSTRAINT "fk_package_items_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_project_id" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_period_project" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_period_version" FOREIGN KEY ("project_period_id", "project_id", "contract_version_id") REFERENCES "project_periods"("id", "project_id", "contract_version_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_contract_item" FOREIGN KEY ("contract_item_id", "contract_version_id") REFERENCES "contract_items"("id", "contract_version_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_service_id" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_package_id" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_deal_client" FOREIGN KEY ("deal_id", "client_id") REFERENCES "deals"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_parent_same_deal" FOREIGN KEY ("parent_contract_id", "deal_id") REFERENCES "contracts"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_current_version" FOREIGN KEY ("current_version_id", "id") REFERENCES "contract_versions"("id", "contract_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_signed_by_id" FOREIGN KEY ("signed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_versions" ADD CONSTRAINT "fk_contract_versions_contract_deal" FOREIGN KEY ("contract_id", "deal_id") REFERENCES "contracts"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contract_versions" ADD CONSTRAINT "fk_contract_versions_source_proposal" FOREIGN KEY ("source_proposal_id", "deal_id") REFERENCES "proposals"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contract_versions" ADD CONSTRAINT "fk_contract_versions_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_versions" ADD CONSTRAINT "fk_contract_versions_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_contract_version_id" FOREIGN KEY ("contract_version_id") REFERENCES "contract_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_service_id" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_package_id" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_parent" FOREIGN KEY ("parent_item_id", "contract_version_id") REFERENCES "contract_items"("id", "contract_version_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contract_approvals" ADD CONSTRAINT "fk_contract_approvals_version_id" FOREIGN KEY ("contract_version_id") REFERENCES "contract_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_approvals" ADD CONSTRAINT "fk_contract_approvals_approver_id" FOREIGN KEY ("approver_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_approvals" ADD CONSTRAINT "fk_contract_approvals_approver_role_id" FOREIGN KEY ("approver_role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_counters" ADD CONSTRAINT "fk_document_counters_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "fk_documents_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "fk_documents_contract_version_id" FOREIGN KEY ("contract_version_id") REFERENCES "contract_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "directions" ADD CONSTRAINT "fk_directions_prolongation_owner_project_role_id" FOREIGN KEY ("prolongation_owner_project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_roles" ADD CONSTRAINT "fk_project_roles_specialization_id" FOREIGN KEY ("specialization_id") REFERENCES "specializations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_complexity_levels" ADD CONSTRAINT "fk_project_complexity_levels_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exchange_rates" ADD CONSTRAINT "fk_exchange_rates_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_manager_user_id_fkey" FOREIGN KEY ("manager_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_anonymized_by_id" FOREIGN KEY ("anonymized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_directions" ADD CONSTRAINT "fk_employee_directions_employee_id" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_directions" ADD CONSTRAINT "fk_employee_directions_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_specializations" ADD CONSTRAINT "employee_specializations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_specializations" ADD CONSTRAINT "employee_specializations_specialization_id_fkey" FOREIGN KEY ("specialization_id") REFERENCES "specializations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_terms" ADD CONSTRAINT "fk_payment_terms_employee_id" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_terms" ADD CONSTRAINT "fk_payment_terms_assignment_employee" FOREIGN KEY ("assignment_id", "employee_id") REFERENCES "project_assignments"("id", "employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_terms" ADD CONSTRAINT "fk_payment_terms_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_terms" ADD CONSTRAINT "fk_payment_terms_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_term_tiers" ADD CONSTRAINT "fk_payment_term_tiers_payment_term_id" FOREIGN KEY ("payment_term_id") REFERENCES "payment_terms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_norms" ADD CONSTRAINT "fk_capacity_norms_project_role_id" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_norms" ADD CONSTRAINT "fk_capacity_norms_employee_id" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_norms" ADD CONSTRAINT "fk_capacity_norms_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_norms" ADD CONSTRAINT "fk_capacity_norms_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_norms" ADD CONSTRAINT "fk_capacity_norms_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_rate_cards" ADD CONSTRAINT "fk_role_rate_cards_project_role_id" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_rate_cards" ADD CONSTRAINT "fk_role_rate_cards_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_project_id" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_role_id" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_assigned_by_id" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_replacement_id" FOREIGN KEY ("replaced_by_assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_source_employee_role" FOREIGN KEY ("source_assignment_id", "employee_id", "project_role_id") REFERENCES "project_assignments"("id", "employee_id", "project_role_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reporting_periods" ADD CONSTRAINT "fk_reporting_periods_project_period" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reporting_periods" ADD CONSTRAINT "reporting_periods_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "reporting_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_confirmations" ADD CONSTRAINT "report_confirmations_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_confirmations" ADD CONSTRAINT "report_confirmations_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "accruals_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "accruals_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "fk_accruals_reporting_project" FOREIGN KEY ("reporting_period_id", "project_id") REFERENCES "reporting_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "fk_accruals_period_project" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "fk_accruals_term_employee" FOREIGN KEY ("payment_term_id", "employee_id") REFERENCES "payment_terms"("id", "employee_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "fk_accruals_acceptance_employee" FOREIGN KEY ("task_acceptance_id", "employee_id") REFERENCES "task_acceptances"("id", "employee_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "accruals_reverses_accrual_id_fkey" FOREIGN KEY ("reverses_accrual_id") REFERENCES "accruals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "accruals_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "accruals_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_schedule_items" ADD CONSTRAINT "payment_schedule_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "reporting_periods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "reporting_periods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_project_deal" FOREIGN KEY ("project_id", "deal_id") REFERENCES "projects"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_contract_version_deal" FOREIGN KEY ("contract_version_id", "deal_id") REFERENCES "contract_versions"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_refusal_reason_id" FOREIGN KEY ("refusal_reason_id") REFERENCES "prolongation_refusal_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_decided_by_id" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_previous_project" FOREIGN KEY ("previous_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_item_assignments" ADD CONSTRAINT "fk_scope_assignments_item_project" FOREIGN KEY ("scope_item_id", "project_id") REFERENCES "project_scope_items"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_item_assignments" ADD CONSTRAINT "fk_scope_assignments_assignment_project" FOREIGN KEY ("assignment_id", "project_id") REFERENCES "project_assignments"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_deal" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_period_project" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_scope_item_period" FOREIGN KEY ("scope_item_id", "project_period_id") REFERENCES "project_scope_items"("id", "project_period_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_assigner" FOREIGN KEY ("assigner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_deleted_by" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_assignee" FOREIGN KEY ("assignee_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_work_unit" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_status_history" ADD CONSTRAINT "fk_task_history_task" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_status_history" ADD CONSTRAINT "fk_task_history_actor" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_task_employee" FOREIGN KEY ("task_id", "employee_id") REFERENCES "tasks"("id", "assignee_employee_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_actor" FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_unit" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_scope" FOREIGN KEY ("scope_item_id") REFERENCES "project_scope_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_period" FOREIGN KEY ("project_period_id") REFERENCES "project_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_approved_by" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_project_client" FOREIGN KEY ("project_id", "client_id") REFERENCES "projects"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_deal_client" FOREIGN KEY ("deal_id", "client_id") REFERENCES "deals"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_client" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_event_client" FOREIGN KEY ("event_id", "client_id") REFERENCES "events"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_contact_client" FOREIGN KEY ("contact_id", "client_id") REFERENCES "client_contacts"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "communication_channels" ADD CONSTRAINT "fk_channels_deal" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_channels" ADD CONSTRAINT "fk_channels_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_channels" ADD CONSTRAINT "fk_channels_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_channels" ADD CONSTRAINT "fk_channels_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_parameter_sets" ADD CONSTRAINT "financial_parameter_sets_direction_id_fkey" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_parameter_sets" ADD CONSTRAINT "financial_parameter_sets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_parameter_sets" ADD CONSTRAINT "financial_parameter_sets_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_expense_items" ADD CONSTRAINT "admin_expense_items_parameter_set_id_fkey" FOREIGN KEY ("parameter_set_id") REFERENCES "financial_parameter_sets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_expense_items" ADD CONSTRAINT "admin_expense_items_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_calculations" ADD CONSTRAINT "economics_calculations_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_calculations" ADD CONSTRAINT "economics_calculations_project_period_id_fkey" FOREIGN KEY ("project_period_id") REFERENCES "project_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_calculations" ADD CONSTRAINT "economics_calculations_parameter_set_id_fkey" FOREIGN KEY ("parameter_set_id") REFERENCES "financial_parameter_sets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_calculations" ADD CONSTRAINT "economics_calculations_calculated_by_id_fkey" FOREIGN KEY ("calculated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_fot_lines" ADD CONSTRAINT "economics_fot_lines_calculation_id_fkey" FOREIGN KEY ("calculation_id") REFERENCES "economics_calculations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_fot_lines" ADD CONSTRAINT "economics_fot_lines_project_role_id_fkey" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_fot_lines" ADD CONSTRAINT "economics_fot_lines_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_direction_id_fkey" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─── Функции ──────────────────────────────────────────────────────────────

-- Снимок неизменяем. Менять можно только служебные поля разрешённого перехода статуса.
CREATE FUNCTION forbid_locked_proposal_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.locked_at IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Locked proposal' USING ERRCODE = '23514', CONSTRAINT = 'trg_proposals_locked', HINT = 'trg_proposals_locked';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','version','updated_at','updated_by_id','approved_at','approved_by_id'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','version','updated_at','updated_by_id','approved_at','approved_by_id'])
       OR NOT (NEW.status = OLD.status
          OR (OLD.status = 'SENT' AND NEW.status IN ('APPROVED','REJECTED'))
          OR (OLD.status = 'APPROVED' AND NEW.status = 'SUPERSEDED'))
       OR (NOT (OLD.status = 'SENT' AND NEW.status = 'APPROVED') AND
          (NEW.approved_at IS DISTINCT FROM OLD.approved_at OR NEW.approved_by_id IS DISTINCT FROM OLD.approved_by_id))
    THEN
      RAISE EXCEPTION 'Locked proposal' USING ERRCODE = '23514', CONSTRAINT = 'trg_proposals_locked', HINT = 'trg_proposals_locked';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

-- Блокировка родителя сериализует правку позиций и фиксацию КП, в том числе raw SQL.
CREATE FUNCTION forbid_locked_proposal_item_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE locked timestamptz;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT locked_at INTO locked FROM proposals WHERE id = OLD.proposal_id FOR UPDATE;
    IF locked IS NOT NULL THEN
      RAISE EXCEPTION 'Locked proposal item' USING ERRCODE = '23514', CONSTRAINT = 'trg_proposal_items_locked', HINT = 'trg_proposal_items_locked';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT locked_at INTO locked FROM proposals WHERE id = NEW.proposal_id FOR UPDATE;
    IF locked IS NOT NULL THEN
      RAISE EXCEPTION 'Locked proposal item' USING ERRCODE = '23514', CONSTRAINT = 'trg_proposal_items_locked', HINT = 'trg_proposal_items_locked';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;

CREATE FUNCTION forbid_locked_contract_version_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.locked_at IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Locked contract version' USING ERRCODE = '23514', HINT = 'trg_contract_versions_locked';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','version','updated_at','updated_by_id','approved_at'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','version','updated_at','updated_by_id','approved_at'])
       OR NOT (NEW.status = OLD.status
         OR (OLD.status = 'ON_APPROVAL' AND NEW.status IN ('APPROVED','REJECTED'))
         OR (OLD.status = 'APPROVED' AND NEW.status = 'SUPERSEDED'))
       OR (NOT (OLD.status = 'ON_APPROVAL' AND NEW.status = 'APPROVED')
         AND NEW.approved_at IS DISTINCT FROM OLD.approved_at)
    THEN
      RAISE EXCEPTION 'Locked contract version' USING ERRCODE = '23514', HINT = 'trg_contract_versions_locked';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION forbid_locked_contract_item_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE locked timestamptz;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT locked_at INTO locked FROM contract_versions WHERE id = OLD.contract_version_id FOR UPDATE;
    IF locked IS NOT NULL THEN
      RAISE EXCEPTION 'Locked contract item' USING ERRCODE = '23514', HINT = 'trg_contract_items_locked';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT locked_at INTO locked FROM contract_versions WHERE id = NEW.contract_version_id FOR UPDATE;
    IF locked IS NOT NULL THEN
      RAISE EXCEPTION 'Locked contract item' USING ERRCODE = '23514', HINT = 'trg_contract_items_locked';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;

CREATE FUNCTION forbid_signed_contract_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.signed_on IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Signed contract' USING ERRCODE = '23514', HINT = 'trg_contracts_signed';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','version','updated_at','updated_by_id'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','version','updated_at','updated_by_id']) THEN
      RAISE EXCEPTION 'Signed contract' USING ERRCODE = '23514', HINT = 'trg_contracts_signed';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION protect_project_assignment_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target project_assignments; source_deal uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Assignment history is immutable' USING ERRCODE='23514',HINT='trg_assignments_history'; END IF;
 IF TG_OP='UPDATE' THEN
   IF (to_jsonb(NEW)-ARRAY['valid_to','end_reason','replaced_by_assignment_id','version','updated_at']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['valid_to','end_reason','replaced_by_assignment_id','version','updated_at'])
     OR (OLD.end_reason IS NOT NULL AND (NEW.end_reason IS DISTINCT FROM OLD.end_reason OR NEW.valid_to IS DISTINCT FROM OLD.valid_to))
     OR (OLD.replaced_by_assignment_id IS NOT NULL AND NEW.replaced_by_assignment_id IS DISTINCT FROM OLD.replaced_by_assignment_id)
     OR (NEW.valid_to IS DISTINCT FROM OLD.valid_to AND NEW.end_reason IS NULL)
   THEN RAISE EXCEPTION 'Assignment history is immutable' USING ERRCODE='23514',HINT='trg_assignments_history'; END IF;
 END IF;
 IF NEW.replaced_by_assignment_id IS NOT NULL THEN
   SELECT * INTO target FROM project_assignments WHERE id=NEW.replaced_by_assignment_id;
   IF target.project_id IS DISTINCT FROM NEW.project_id OR target.deal_id IS DISTINCT FROM NEW.deal_id THEN
     RAISE EXCEPTION 'Replacement is in another context' USING ERRCODE='23514',HINT='trg_assignments_history';
   END IF;
 END IF;
 IF TG_OP='INSERT' AND NEW.source_assignment_id IS NOT NULL THEN
   SELECT deal_id INTO source_deal FROM projects WHERE id=NEW.project_id;
   IF NOT EXISTS (SELECT 1 FROM project_assignments WHERE id=NEW.source_assignment_id AND stage='PRELIMINARY' AND deal_id=source_deal) THEN
     RAISE EXCEPTION 'Conversion is in another deal' USING ERRCODE='23514',HINT='trg_assignments_history';
   END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_project_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.deal_id,NEW.direction_id,NEW.client_id,NEW.contract_id) IS DISTINCT FROM (OLD.deal_id,OLD.direction_id,OLD.client_id,OLD.contract_id) THEN
   RAISE EXCEPTION 'Project origin is immutable' USING ERRCODE='23514',HINT='trg_projects_origin';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_project_period_chain() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.previous_period_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM project_periods WHERE id=NEW.previous_period_id AND project_id=NEW.project_id AND seq_no<NEW.seq_no AND ends_on<NEW.starts_on) THEN
   RAISE EXCEPTION 'Invalid period chain' USING ERRCODE='23514',HINT='ck_project_periods_previous';
 END IF;
 IF TG_OP='UPDATE' AND OLD.prolongation_result <> 'PENDING' AND
   (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Period decision is immutable' USING ERRCODE='23514',HINT='trg_periods_chain';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_work_task() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.scope_item_id IS NOT NULL AND NEW.work_unit_id IS DISTINCT FROM (SELECT work_unit_id FROM project_scope_items WHERE id=NEW.scope_item_id) THEN
     RAISE EXCEPTION 'Task unit differs from scope' USING ERRCODE='23514',HINT='ck_tasks_scope_unit';
   END IF;
   IF NEW.status<>'ASSIGNED' THEN RAISE EXCEPTION 'New task must be assigned' USING ERRCODE='23514',HINT='trg_tasks_lifecycle'; END IF;
   RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-ARRAY['status','assigner_user_id','submitted_at','accepted_at','cancelled_at','cancel_reason','deleted_at','deleted_by_id','version','updated_at','updated_by_id']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['status','assigner_user_id','submitted_at','accepted_at','cancelled_at','cancel_reason','deleted_at','deleted_by_id','version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Task origin is immutable' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 IF (OLD.status IN ('ACCEPTED','CANCELLED') OR OLD.deleted_at IS NOT NULL) AND
    (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Task is closed' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 IF NEW.status<>OLD.status AND NOT (
   (OLD.status='ASSIGNED' AND NEW.status='IN_PROGRESS') OR
   (OLD.status IN ('IN_PROGRESS','REWORK') AND NEW.status='ON_REVIEW') OR
   (OLD.status='ON_REVIEW' AND NEW.status IN ('REWORK','ACCEPTED')) OR
   (OLD.status IN ('IN_PROGRESS','ON_REVIEW','REWORK') AND NEW.status='CANCELLED')) THEN
   RAISE EXCEPTION 'Invalid task transition' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_work_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_status "TaskStatus";
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Task history is immutable' USING ERRCODE='23514',HINT='trg_task_history_immutable'; END IF;
 SELECT status INTO current_status FROM tasks WHERE id=NEW.task_id FOR UPDATE;
 IF current_status IS DISTINCT FROM NEW.to_status THEN RAISE EXCEPTION 'History does not match task' USING ERRCODE='23514',HINT='trg_task_history_immutable'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_work_acceptance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t tasks;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Acceptance is immutable' USING ERRCODE='23514',HINT='trg_task_acceptances_immutable'; END IF;
 SELECT * INTO t FROM tasks WHERE id=NEW.task_id FOR UPDATE;
 IF t.status<>'ACCEPTED' OR NEW.accepted_by_id IS DISTINCT FROM t.assigner_user_id OR NEW.employee_id IS DISTINCT FROM t.assignee_employee_id OR
    NEW.scope_item_id IS DISTINCT FROM t.scope_item_id OR NEW.project_period_id IS DISTINCT FROM t.project_period_id OR NEW.work_unit_id IS DISTINCT FROM t.work_unit_id OR NEW.accepted_at IS DISTINCT FROM t.accepted_at THEN
   RAISE EXCEPTION 'Acceptance does not match task' USING ERRCODE='23514',HINT='trg_task_acceptances_immutable';
 END IF;
 RETURN NEW;
END $$;

-- Нельзя зафиксировать ACCEPTED без приёмки, но обе строки создаются одной транзакцией.
CREATE FUNCTION check_work_acceptance_exists() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM tasks WHERE id=NEW.id AND status='ACCEPTED') AND NOT EXISTS (SELECT 1 FROM task_acceptances WHERE task_id=NEW.id) THEN
   RAISE EXCEPTION 'Accepted task requires acceptance' USING ERRCODE='23514',HINT='trg_tasks_acceptance_required';
 END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION protect_work_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.deal_id,NEW.project_id,NEW.client_id,NEW.type,NEW.created_by_id,NEW.created_at) IS DISTINCT FROM (OLD.deal_id,OLD.project_id,OLD.client_id,OLD.type,OLD.created_by_id,OLD.created_at) THEN
   RAISE EXCEPTION 'Event origin is immutable' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 IF OLD.status IN ('COMPLETED','CANCELLED') AND (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Event is closed' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 IF (NEW.starts_at,NEW.ends_at,NEW.location_or_url) IS DISTINCT FROM (OLD.starts_at,OLD.ends_at,OLD.location_or_url) AND NEW.approved_at IS NOT NULL THEN
   RAISE EXCEPTION 'New date requires approval' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_event_participants() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_id_to_check uuid;
BEGIN
 event_id_to_check=CASE WHEN TG_OP='DELETE' THEN OLD.event_id ELSE NEW.event_id END;
 PERFORM id FROM events WHERE id=event_id_to_check AND status NOT IN ('COMPLETED','CANCELLED') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Event is closed' USING ERRCODE='23514',HINT='trg_event_participants_open'; END IF;
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Replace participant with an audited remove and add' USING ERRCODE='23514',HINT='trg_event_participants_open'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_channel_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.deal_id,NEW.project_id,NEW.provider,NEW.created_by_id,NEW.created_at) IS DISTINCT FROM (OLD.deal_id,OLD.project_id,OLD.provider,OLD.created_by_id,OLD.created_at) THEN
   RAISE EXCEPTION 'Channel origin is immutable' USING ERRCODE='23514',HINT='trg_channels_origin';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_financial_parameters() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND OLD.status<>'DRAFT' THEN
  RAISE EXCEPTION 'Financial parameters are immutable' USING ERRCODE='23514',HINT='trg_fin_params_locked';
 END IF;
 IF TG_OP='UPDATE' AND OLD.status<>'DRAFT' AND
  (OLD.status<>'ACTIVE' OR NEW.status<>'ARCHIVED' OR
   (to_jsonb(OLD)-'status'-'version'-'updated_at') IS DISTINCT FROM (to_jsonb(NEW)-'status'-'version'-'updated_at')) THEN
  RAISE EXCEPTION 'Financial parameters are immutable' USING ERRCODE='23514',HINT='trg_fin_params_locked';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_admin_expenses() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_id uuid;
BEGIN
 parent_id:=CASE WHEN TG_OP='DELETE' THEN OLD.parameter_set_id ELSE NEW.parameter_set_id END;
 -- Сначала блокируем владельца: изменение строк не гоняется с активацией набора.
 PERFORM 1 FROM financial_parameter_sets WHERE id=parent_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM financial_parameter_sets WHERE id=parent_id AND status<>'DRAFT') OR
  (TG_OP='UPDATE' AND NEW.parameter_set_id<>OLD.parameter_set_id) THEN
  RAISE EXCEPTION 'Administrative expense snapshot is locked' USING ERRCODE='23514',HINT='trg_admin_expenses_locked';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION protect_economics_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Economics snapshot is immutable' USING ERRCODE='23514',HINT='trg_economics_immutable';
END $$;

CREATE FUNCTION protect_accrual() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source accruals; acceptance task_acceptances; parent_project uuid; term payment_terms;
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'Accrual deletion is forbidden' USING ERRCODE='23514',HINT='trg_accruals_locked';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF (OLD.idempotency_key,OLD.employee_id,OLD.kind,OLD.created_by_id,OLD.created_at) IS DISTINCT FROM
     (NEW.idempotency_key,NEW.employee_id,NEW.kind,NEW.created_by_id,NEW.created_at) OR
   (OLD.status IN ('APPROVED','PAID','CANCELLED') AND
    (OLD.status<>'APPROVED' OR NEW.status<>'PAID' OR
     (to_jsonb(OLD)-'status'-'version'-'updated_at') IS DISTINCT FROM (to_jsonb(NEW)-'status'-'version'-'updated_at'))) THEN
   RAISE EXCEPTION 'Accrual is immutable' USING ERRCODE='23514',HINT='trg_accruals_locked';
  END IF;
 END IF;
 IF NEW.payment_term_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.payment_term_id IS DISTINCT FROM OLD.payment_term_id) THEN
  SELECT * INTO term FROM payment_terms WHERE id=NEW.payment_term_id FOR SHARE;
  IF term.id IS NULL OR term.employee_id<>NEW.employee_id OR term.currency<>NEW.currency OR
   (NEW.kind='SALARY' AND term.scheme NOT IN ('FIXED','FIXED_PLUS_PER_PROJECT')) OR
   (NEW.kind='PROJECT_RATE' AND term.scheme NOT IN ('PER_PROJECT','FIXED_PLUS_PER_PROJECT')) OR
   (NEW.kind='PER_UNIT' AND term.scheme<>'PER_UNIT') THEN
   RAISE EXCEPTION 'Payment terms do not match' USING ERRCODE='23514',HINT='ck_accruals_term_source';
  END IF;
  NEW.payment_term_snapshot:=jsonb_build_object('scheme',term.scheme,'fixedAmount',term.fixed_amount::text,'perProjectAmount',term.per_project_amount::text,'unitRate',term.unit_rate::text,'workUnitId',term.work_unit_id,'currency',term.currency);
 END IF;
 IF TG_OP='UPDATE' AND NEW.payment_term_id IS NOT DISTINCT FROM OLD.payment_term_id THEN
  NEW.payment_term_snapshot:=OLD.payment_term_snapshot;
 END IF;
 IF NEW.payment_term_id IS NULL THEN NEW.payment_term_snapshot:=NULL; END IF;
 IF NEW.task_acceptance_id IS NOT NULL THEN
  SELECT * INTO acceptance FROM task_acceptances WHERE id=NEW.task_acceptance_id;
  SELECT project_id INTO parent_project FROM tasks WHERE id=acceptance.task_id;
  IF (NEW.kind='PER_UNIT' AND NEW.payment_term_id IS NOT NULL AND (NEW.payment_term_snapshot->>'workUnitId') IS DISTINCT FROM acceptance.work_unit_id::text) OR acceptance.id IS NULL OR (NEW.kind='PER_UNIT' AND (acceptance.work_unit_id IS NULL OR acceptance.accepted_volume<=0)) OR acceptance.employee_id<>NEW.employee_id OR parent_project IS DISTINCT FROM NEW.project_id OR
     acceptance.project_period_id IS DISTINCT FROM NEW.project_period_id THEN
   RAISE EXCEPTION 'Accrual acceptance does not match' USING ERRCODE='23514',HINT='ck_accruals_acceptance_source';
  END IF;
 END IF;
 IF NEW.kind='REVERSAL' THEN
  SELECT * INTO source FROM accruals WHERE id=NEW.reverses_accrual_id FOR UPDATE;
  IF source.id IS NULL OR source.kind='REVERSAL' OR source.status NOT IN ('APPROVED','PAID') OR
   (NEW.employee_id,NEW.project_id,NEW.project_period_id,NEW.reporting_period_id,NEW.payment_term_id,NEW.task_acceptance_id,NEW.currency,NEW.fx_rate,NEW.fx_rate_date,NEW.amount,NEW.amount_kzt)
   IS DISTINCT FROM (source.employee_id,source.project_id,source.project_period_id,source.reporting_period_id,source.payment_term_id,source.task_acceptance_id,source.currency,source.fx_rate,source.fx_rate_date,-source.amount,-source.amount_kzt) THEN
   RAISE EXCEPTION 'Reversal must match the original accrual' USING ERRCODE='23514',HINT='ck_accruals_reversal_source';
  END IF;
  NEW.payment_term_snapshot:=source.payment_term_snapshot;
 END IF;
 RETURN NEW;
END $$;

-- Состав строк тоже принадлежит снимку: после коммита нельзя дописать новую роль.
CREATE FUNCTION check_economics_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; snapshot economics_calculations; actual_count bigint; actual_total numeric;
BEGIN
 IF TG_TABLE_NAME='economics_calculations' THEN target:=NEW.id; ELSE target:=NEW.calculation_id; END IF;
 SELECT * INTO snapshot FROM economics_calculations WHERE id=target;
 SELECT count(*),coalesce(sum(line_total),0) INTO actual_count,actual_total FROM economics_fot_lines WHERE calculation_id=target;
 IF actual_count<>snapshot.line_count OR round(actual_total,2)<>snapshot.fot_total THEN
  RAISE EXCEPTION 'Economics lines do not match snapshot' USING ERRCODE='23514',HINT='ck_economics_lines_snapshot';
 END IF;
 RETURN NULL;
END $$;

-- Роли только архивируются: на них ссылаются выданные роли, журнал и решения по договорам.
-- Системная роль не меняется совсем, у остальных постоянны код и признак системной.
-- Миграция, которой нужно поправить системную роль, отключает триггер на время правки
CREATE FUNCTION protect_roles() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Roles are archived, not deleted' USING ERRCODE = '23514', CONSTRAINT = 'trg_roles_protected', HINT = 'trg_roles_protected';
  END IF;
  IF OLD.is_system OR NEW.is_system <> OLD.is_system OR NEW.code IS DISTINCT FROM OLD.code THEN
    RAISE EXCEPTION 'System role, role code and system flag are read-only' USING ERRCODE = '23514', CONSTRAINT = 'trg_roles_protected', HINT = 'trg_roles_protected';
  END IF;
  RETURN NEW;
END $$;

-- ─── Ограничения CHECK и EXCLUDE ──────────────────────────────────────────

-- Системных ролей ровно три, их коды знает код (access/policy/system-roles.ts), и они
-- действуют во всех направлениях. Коды ресурса и уровня — из каталога доступа
ALTER TABLE "roles"
    ADD CONSTRAINT "ck_roles_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$'),
    ADD CONSTRAINT "ck_roles_name" CHECK (btrim("name") <> '' AND btrim("description") <> ''),
    ADD CONSTRAINT "ck_roles_system" CHECK (
        NOT "is_system"
        OR ("code" IN ('ADMIN', 'CEO', 'OPERATIONS_DIRECTOR') AND "direction_mode" = 'ALL' AND "is_active")),
    ADD CONSTRAINT "ck_roles_version" CHECK ("version" > 0);

-- Права системной роли заданы в коде: строку для неё не пропустит составной FK
ALTER TABLE "role_grants"
    ADD CONSTRAINT "ck_role_grants_not_system" CHECK (NOT "is_system"),
    ADD CONSTRAINT "ck_role_grants_codes" CHECK ("resource" ~ '^[a-z][a-z0-9_]*$' AND "level" ~ '^[A-Z][A-Z0-9_]*$');

-- Свои направления бывают только у роли с режимом FIXED: составной FK на roles
ALTER TABLE "role_directions"
    ADD CONSTRAINT "ck_role_directions_fixed" CHECK ("direction_mode" = 'FIXED');

ALTER TABLE "users"
    ADD CONSTRAINT "ck_users_email_normalized" CHECK ("email" = lower(btrim("email")));

ALTER TABLE "auth_sessions"
    ADD CONSTRAINT "ck_auth_sessions_expires_after_created" CHECK ("expires_at" > "created_at"),
    ADD CONSTRAINT "ck_auth_sessions_rotation" CHECK (("rotated_at" IS NULL) = ("previous_token_hash" IS NULL)),
    ADD CONSTRAINT "ck_auth_sessions_revocation" CHECK (("revoked_at" IS NULL) = ("revoked_reason" IS NULL));

ALTER TABLE "auth_throttles"
    ADD CONSTRAINT "ck_auth_throttles_attempts" CHECK ("attempts" >= 0);

ALTER TABLE "clients"
    ADD CONSTRAINT "ck_clients_bin_iin"
      CHECK (bin_iin IS NULL OR bin_iin ~ '^[0-9]{12}$');

ALTER TABLE "client_contacts"
    ADD CONSTRAINT "ck_client_contacts_consent" CHECK (
        (consent_given_on IS NULL) = (consent_basis IS NULL)
        AND (consent_document_ref IS NULL OR consent_given_on IS NOT NULL)),
    ADD CONSTRAINT "ck_client_contacts_anonymized" CHECK (anonymized_at IS NULL OR (
      NOT is_active AND NOT is_primary AND phone IS NULL AND email IS NULL
      AND position IS NULL AND consent_document_ref IS NULL
      AND full_name = 'Обезличенный контакт ' || left(id::text, 8)));

ALTER TABLE "deals"
    ADD CONSTRAINT "ck_deals_direction_from_calculation" CHECK (
        stage IN ('NEW_LEAD','QUALIFICATION','FIRST_CALL') OR direction_id IS NOT NULL),
    ADD CONSTRAINT "ck_deals_loss_rules" CHECK (
      (status = 'LOST' AND stage NOT IN ('CONTRACT_APPROVAL','CONTRACT_SIGNED')
        AND lost_reason_id IS NOT NULL AND lost_comment IS NOT NULL
        AND btrim(lost_comment) <> '' AND lost_at IS NOT NULL)
      OR (status <> 'LOST' AND lost_reason_id IS NULL AND lost_comment IS NULL AND lost_at IS NULL)),
    ADD CONSTRAINT "ck_deals_won_stage" CHECK ((status = 'WON') = (stage = 'CONTRACT_SIGNED')),
    ADD CONSTRAINT "ck_deals_amount_non_negative" CHECK (amount >= 0);

ALTER TABLE "proposals"
    ADD CONSTRAINT "ck_proposals_currency" CHECK (currency ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "ck_proposals_fx_rate" CHECK (
      (currency = 'KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL)
      OR (currency <> 'KZT' AND fx_rate IS NOT NULL AND fx_rate > 0 AND fx_rate_date IS NOT NULL)),
    ADD CONSTRAINT "ck_proposals_amounts_non_negative" CHECK (total_amount >= 0 AND discount_amount >= 0),
    ADD CONSTRAINT "ck_proposals_version_no" CHECK (version_no > 0),
    ADD CONSTRAINT "ck_proposals_lock_state" CHECK (
      (status = 'DRAFT') = (locked_at IS NULL)
      AND ((status IN ('APPROVED','SUPERSEDED')) = (approved_at IS NOT NULL AND approved_by_id IS NOT NULL)));

ALTER TABLE "proposal_items"
    ADD CONSTRAINT "ck_proposal_items_source" CHECK (
        (source = 'SERVICE' AND service_id IS NOT NULL AND package_id IS NULL)
        OR (source = 'PACKAGE' AND package_id IS NOT NULL AND service_id IS NULL)
        OR (source = 'MANUAL' AND service_id IS NULL AND package_id IS NULL)),
    ADD CONSTRAINT "ck_proposal_items_volume" CHECK (volume IS NULL OR (work_unit_id IS NOT NULL AND volume > 0)),
    ADD CONSTRAINT "ck_proposal_items_amounts" CHECK (line_no > 0 AND quantity > 0 AND unit_price >= 0 AND total_price >= 0),
    ADD CONSTRAINT "ck_proposal_items_parent" CHECK (parent_item_id IS NULL OR parent_item_id <> id);

ALTER TABLE "projects"
    -- Инварианты §5.4: даты периодов включительны; назначения используют [from,to).
    ADD CONSTRAINT ck_projects_dates CHECK (
      (start_date IS NULL AND end_date IS NULL) OR (start_date IS NOT NULL AND end_date IS NOT NULL AND end_date >= start_date)),
    ADD CONSTRAINT ck_projects_lifecycle CHECK ((status NOT IN ('COMPLETED','TERMINATED') OR closed_at IS NOT NULL) AND (status <> 'ACTIVE' OR launched_at IS NOT NULL));

ALTER TABLE "services"
    ADD CONSTRAINT "ck_services_unit_price_non_negative" CHECK ("unit_price" >= 0),
    ADD CONSTRAINT "ck_services_base_volume" CHECK ("base_volume" IS NULL OR ("base_volume" > 0 AND "work_unit_id" IS NOT NULL)),
    ADD CONSTRAINT "ck_services_valid_period" CHECK ("valid_from" <= "valid_to");

ALTER TABLE "packages"
    ADD CONSTRAINT "ck_packages_price_non_negative" CHECK ("price" >= 0),
    ADD CONSTRAINT "ck_packages_valid_period" CHECK ("valid_from" <= "valid_to");

ALTER TABLE "package_items"
    ADD CONSTRAINT "ck_package_items_source" CHECK (("source" = 'CATALOG') = ("service_id" IS NOT NULL)),
    ADD CONSTRAINT "ck_package_items_quantity_non_negative" CHECK ("quantity" >= 0),
    ADD CONSTRAINT "ck_package_items_unit_price_non_negative" CHECK ("unit_price" >= 0),
    ADD CONSTRAINT "ck_package_items_volume" CHECK ("volume" IS NULL OR ("volume" > 0 AND "work_unit_id" IS NOT NULL));

ALTER TABLE "project_scope_items"
    ADD CONSTRAINT ck_scope_items_source CHECK (num_nonnulls(service_id,package_id) <= 1 AND (contract_item_id IS NULL OR contract_version_id IS NOT NULL)),
    ADD CONSTRAINT ck_scope_items_volume CHECK (planned_volume IS NULL OR (planned_volume > 0 AND work_unit_id IS NOT NULL)),
    ADD CONSTRAINT ck_scope_items_amounts CHECK (quantity > 0 AND unit_price >= 0 AND total_price >= 0);

ALTER TABLE "contracts"
    ADD CONSTRAINT ck_contracts_appendix CHECK (
        (kind = 'CONTRACT' AND parent_contract_id IS NULL AND appendix_no IS NULL)
        OR (kind = 'APPENDIX' AND parent_contract_id IS NOT NULL AND appendix_no IS NOT NULL AND appendix_no > 0 AND parent_contract_id <> id)),
    ADD CONSTRAINT ck_contracts_signed_fields CHECK (
      (status IN ('DRAFT','ON_APPROVAL') AND num_nonnulls(signed_by_id,signed_on,signed_document_url) = 0)
      OR (status IN ('SIGNED','COMPLETED') AND num_nonnulls(signed_by_id,signed_on,signed_document_url) = 3 AND current_version_id IS NOT NULL AND btrim(signed_document_url) <> '')
      OR (status = 'TERMINATED' AND (num_nonnulls(signed_by_id,signed_on,signed_document_url) = 0
        OR (num_nonnulls(signed_by_id,signed_on,signed_document_url) = 3 AND current_version_id IS NOT NULL AND btrim(signed_document_url) <> ''))));

ALTER TABLE "contract_versions"
    ADD CONSTRAINT ck_contract_versions_currency CHECK (currency ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT ck_contract_versions_fx_rate CHECK (
      (currency = 'KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL)
      OR (currency <> 'KZT' AND fx_rate IS NOT NULL AND fx_rate > 0 AND fx_rate_date IS NOT NULL)),
    ADD CONSTRAINT ck_contract_versions_amounts CHECK (amount >= 0 AND discount_amount >= 0),
    ADD CONSTRAINT ck_contract_versions_valid_period CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on),
    ADD CONSTRAINT ck_contract_versions_period CHECK (
      (period_length IS NULL AND period_unit IS NULL) OR (period_length IS NOT NULL AND period_length > 0 AND period_unit IS NOT NULL)),
    ADD CONSTRAINT ck_contract_versions_lock_state CHECK (
      (status = 'DRAFT') = (locked_at IS NULL)
      AND ((status IN ('APPROVED','SUPERSEDED')) = (approved_at IS NOT NULL))),
    ADD CONSTRAINT ck_contract_versions_version_no CHECK (version_no > 0);

ALTER TABLE "contract_items"
    ADD CONSTRAINT ck_contract_items_source CHECK (
        (source = 'SERVICE' AND service_id IS NOT NULL AND package_id IS NULL)
        OR (source = 'PACKAGE' AND package_id IS NOT NULL AND service_id IS NULL)
        OR (source = 'MANUAL' AND service_id IS NULL AND package_id IS NULL)),
    ADD CONSTRAINT ck_contract_items_volume CHECK (volume IS NULL OR (work_unit_id IS NOT NULL AND volume > 0)),
    ADD CONSTRAINT ck_contract_items_amounts CHECK (line_no > 0 AND quantity > 0 AND unit_price >= 0 AND total_price >= 0),
    ADD CONSTRAINT ck_contract_items_parent CHECK (parent_item_id IS NULL OR parent_item_id <> id);

ALTER TABLE "contract_approvals"
    ADD CONSTRAINT ck_contract_approvals_decision CHECK (
        (decision = 'PENDING') = (decided_at IS NULL)
        AND (decision <> 'REJECTED' OR (comment IS NOT NULL AND btrim(comment) <> '')));

ALTER TABLE "document_counters"
    ADD CONSTRAINT ck_document_counters_value CHECK (last_value > 0 AND year BETWEEN 1900 AND 9999);

ALTER TABLE "documents"
    ADD CONSTRAINT ck_documents_binding CHECK (num_nonnulls(client_id,project_id,contract_id,deal_id,contract_version_id) >= 1),
    ADD CONSTRAINT ck_documents_size CHECK (size_bytes IS NULL OR size_bytes >= 0);

ALTER TABLE "directions"
    ADD CONSTRAINT "ck_directions_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$'),
    ADD CONSTRAINT "ck_directions_color" CHECK ("color" ~ '^#[0-9A-F]{6}$'),
    ADD CONSTRAINT "ck_directions_contract_number_prefix" CHECK ("contract_number_prefix" ~ '^[A-Z][A-Z0-9]{1,9}$'),
    ADD CONSTRAINT "ck_directions_prolongation_lead_days" CHECK ("prolongation_lead_days" BETWEEN 1 AND 60);

ALTER TABLE "project_roles"
    ADD CONSTRAINT "ck_project_roles_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$');

ALTER TABLE "work_units"
    ADD CONSTRAINT "ck_work_units_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$');

ALTER TABLE "deal_loss_reasons"
    ADD CONSTRAINT "ck_deal_loss_reasons_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$');

ALTER TABLE "prolongation_refusal_reasons"
    ADD CONSTRAINT "ck_prolongation_refusal_reasons_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$');

ALTER TABLE "project_complexity_levels"
    ADD CONSTRAINT "ck_complexity_level_range" CHECK ("level" BETWEEN 1 AND 5),
    ADD CONSTRAINT "ck_complexity_coefficient_positive" CHECK ("coefficient" > 0);

ALTER TABLE "exchange_rates"
    ADD CONSTRAINT "ck_exchange_rates_currency" CHECK ("currency" ~ '^[A-Z]{3}$' AND "currency" <> 'KZT'),
    ADD CONSTRAINT "ck_exchange_rates_rate_positive" CHECK ("rate_to_kzt" > 0);

ALTER TABLE "specializations"
    ADD CONSTRAINT "ck_specializations_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$'),
    ADD CONSTRAINT "ck_specializations_system_active" CHECK ("code" IS NULL OR "is_active");

ALTER TABLE "employees"
    ADD CONSTRAINT "ck_employees_external_no_account" CHECK ("category" = 'STAFF' OR "user_id" IS NULL),
    ADD CONSTRAINT "ck_employees_organization_external" CHECK ("category" = 'FREELANCER' OR NOT "is_organization"),
    ADD CONSTRAINT "ck_employees_consent" CHECK (
        ("consent_given_on" IS NULL) = ("consent_basis" IS NULL)
        AND ("consent_document_ref" IS NULL OR "consent_basis" IS NOT NULL)
    ),
    ADD CONSTRAINT "ck_employees_anonymized" CHECK (
        "anonymized_at" IS NULL
        OR (NOT "is_active" AND num_nonnulls("user_id", "email", "phone", "notes", "consent_document_ref") = 0)
    );

ALTER TABLE "payment_terms"
    ADD CONSTRAINT "ck_payment_terms_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "ck_payment_terms_amounts_non_negative" CHECK ("fixed_amount" >= 0 AND "per_project_amount" >= 0 AND "unit_rate" >= 0),
    ADD CONSTRAINT "ck_payment_terms_valid_period" CHECK ("valid_from" <= "valid_to"),
    -- Единственное место, где описаны поля каждой схемы. ELSE false: новую схему нельзя
    -- добавить, не описав её поля
    ADD CONSTRAINT "ck_payment_terms_scheme_fields" CHECK (
        CASE "scheme"
            WHEN 'FIXED' THEN
                "fixed_amount" IS NOT NULL
                AND num_nonnulls("per_project_amount", "unit_rate", "work_unit_id") = 0
            WHEN 'PER_PROJECT' THEN
                "per_project_amount" IS NOT NULL
                AND num_nonnulls("fixed_amount", "unit_rate", "work_unit_id") = 0
            WHEN 'FIXED_PLUS_PER_PROJECT' THEN
                num_nulls("fixed_amount", "per_project_amount") = 0
                AND num_nonnulls("unit_rate", "work_unit_id") = 0
            WHEN 'PER_UNIT' THEN
                num_nulls("unit_rate", "work_unit_id") = 0
                AND num_nonnulls("fixed_amount", "per_project_amount") = 0
            WHEN 'MANUAL' THEN
                "comment" IS NOT NULL
                AND num_nonnulls("per_project_amount", "unit_rate", "work_unit_id") = 0
            ELSE false
        END
    ),
    -- На одну дату действуют только одни базовые условия сотрудника и одни условия назначения
    ADD CONSTRAINT "ex_payment_terms_base_no_overlap" EXCLUDE USING gist (
        "employee_id" WITH =,
        daterange("valid_from", "valid_to", '[]') WITH &&
    ) WHERE ("assignment_id" IS NULL),
    ADD CONSTRAINT "ex_payment_terms_individual_no_overlap" EXCLUDE USING gist (
        "assignment_id" WITH =,
        daterange("valid_from", "valid_to", '[]') WITH &&
    ) WHERE ("assignment_id" IS NOT NULL);

ALTER TABLE "payment_term_tiers"
    ADD CONSTRAINT "ck_payment_term_tiers_volume" CHECK ("from_volume" >= 0 AND "from_volume" < "to_volume"),
    ADD CONSTRAINT "ck_payment_term_tiers_rate_non_negative" CHECK ("rate" >= 0);

ALTER TABLE "capacity_norms"
    ADD CONSTRAINT "ck_capacity_norms_subject" CHECK (num_nonnulls("project_role_id", "employee_id") >= 1),
    ADD CONSTRAINT "ck_capacity_norms_unit" CHECK (("metric" = 'UNITS_PER_MONTH') = ("work_unit_id" IS NOT NULL)),
    ADD CONSTRAINT "ck_capacity_norms_value" CHECK ("value" > 0 AND ("metric" <> 'MAX_ACTIVE_PROJECTS' OR "value" = trunc("value"))),
    ADD CONSTRAINT "ck_capacity_norms_valid_period" CHECK ("valid_from" <= "valid_to"),
    -- NULL в EXCLUDE ни с чем не пересекается, поэтому вместо него — нулевой UUID
    ADD CONSTRAINT "ex_capacity_norms_no_overlap" EXCLUDE USING gist (
        (COALESCE("project_role_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        (COALESCE("employee_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        (COALESCE("direction_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        (COALESCE("work_unit_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        "metric" WITH =,
        daterange("valid_from", "valid_to", '[]') WITH &&
    );

ALTER TABLE "role_rate_cards"
    ADD CONSTRAINT "ck_role_rate_cards_amounts_non_negative" CHECK ("base_salary" >= 0 AND "rate_per_project" >= 0),
    -- На это число делят оклад, поэтому ноль недопустим
    ADD CONSTRAINT "ck_role_rate_cards_planned_projects" CHECK ("planned_projects_per_person" > 0),
    ADD CONSTRAINT "ck_role_rate_cards_valid_period" CHECK ("valid_from" <= "valid_to"),
    ADD CONSTRAINT "ex_role_rate_cards_no_overlap" EXCLUDE USING gist (
        "project_role_id" WITH =,
        (COALESCE("direction_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        daterange("valid_from", "valid_to", '[]') WITH &&
    );

ALTER TABLE "project_assignments"
    ADD CONSTRAINT ck_assignments_single_binding CHECK ((stage='PRELIMINARY' AND deal_id IS NOT NULL AND project_id IS NULL) OR (stage='CONFIRMED' AND project_id IS NOT NULL AND deal_id IS NULL)),
    ADD CONSTRAINT ck_assignments_period CHECK (valid_to IS NULL OR valid_to > valid_from OR (valid_to=valid_from AND end_reason IS NOT NULL)),
    ADD CONSTRAINT ck_assignments_end CHECK ((end_reason IS NULL OR valid_to IS NOT NULL) AND (replaced_by_assignment_id IS NULL OR (end_reason='REPLACED' AND replaced_by_assignment_id<>id)) AND (source_assignment_id IS NULL OR (stage='CONFIRMED' AND source_assignment_id<>id))),
    ADD CONSTRAINT ex_assignments_no_overlap EXCLUDE USING gist (project_id WITH =,employee_id WITH =,project_role_id WITH =,daterange(valid_from,valid_to,'[)') WITH &&) WHERE (project_id IS NOT NULL),
    ADD CONSTRAINT ex_preliminary_assignments_no_overlap EXCLUDE USING gist (deal_id WITH =,employee_id WITH =,project_role_id WITH =,daterange(valid_from,valid_to,'[)') WITH &&) WHERE (deal_id IS NOT NULL);

ALTER TABLE "accruals"
    ADD CONSTRAINT ck_accruals_salary_not_project CHECK (kind<>'SALARY' OR (project_id IS NULL AND project_period_id IS NULL AND reporting_period_id IS NULL AND task_acceptance_id IS NULL)),
    ADD CONSTRAINT ck_accruals_unit_acceptance CHECK (kind<>'PER_UNIT' OR (task_acceptance_id IS NOT NULL AND project_id IS NOT NULL)),
    ADD CONSTRAINT ck_accruals_project_rate CHECK (kind<>'PROJECT_RATE' OR project_id IS NOT NULL),
    ADD CONSTRAINT ck_accruals_month CHECK (extract(day FROM accrual_month)=1),
    ADD CONSTRAINT ck_accruals_binding CHECK ((project_period_id IS NULL AND reporting_period_id IS NULL) OR project_id IS NOT NULL),
    ADD CONSTRAINT ck_accruals_approval CHECK ((approved_by_id IS NULL)=(approved_at IS NULL) AND (status NOT IN ('APPROVED','PAID') OR approved_at IS NOT NULL)),
    ADD CONSTRAINT ck_accruals_version CHECK (version>0),
    ADD CONSTRAINT ck_accruals_key CHECK (btrim(idempotency_key)<>''),
    ADD CONSTRAINT ck_accruals_reversal CHECK ((kind='REVERSAL' AND reverses_accrual_id IS NOT NULL AND amount<0 AND comment IS NOT NULL AND btrim(comment)<>'') OR (kind<>'REVERSAL' AND reverses_accrual_id IS NULL AND amount>=0)),
    ADD CONSTRAINT ck_accruals_currency CHECK (currency ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT ck_accruals_fx_rate CHECK ((currency='KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL) OR (currency<>'KZT' AND fx_rate IS NOT NULL AND fx_rate>0 AND fx_rate<>'NaN'::numeric AND fx_rate_date IS NOT NULL)),
    ADD CONSTRAINT ck_accruals_amount_kzt CHECK (amount_kzt=round(amount*coalesce(fx_rate,1),2) AND amount<>'NaN'::numeric);

ALTER TABLE "payment_schedule_items"
    ADD CONSTRAINT ck_schedule_currency CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE "invoices"
    ADD CONSTRAINT ck_invoices_currency CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE "payments"
    ADD CONSTRAINT ck_payments_currency CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE "project_periods"
    ADD CONSTRAINT ck_project_periods_valid_dates CHECK (ends_on >= starts_on AND prolongation_due_on < ends_on AND seq_no > 0),
    ADD CONSTRAINT ck_project_periods_refusal_reason CHECK ((prolongation_result = 'NOT_EXTENDED' AND refusal_reason_id IS NOT NULL) OR (prolongation_result <> 'NOT_EXTENDED' AND refusal_reason_id IS NULL)),
    ADD CONSTRAINT ck_project_periods_decision CHECK ((prolongation_result = 'PENDING' AND decided_at IS NULL AND decided_by_id IS NULL) OR (prolongation_result <> 'PENDING' AND decided_at IS NOT NULL AND decided_by_id IS NOT NULL)),
    ADD CONSTRAINT ck_project_periods_previous CHECK (previous_period_id IS NULL OR previous_period_id <> id),
    ADD CONSTRAINT ex_project_periods_no_overlap EXCLUDE USING gist (project_id WITH =, daterange(starts_on,ends_on,'[]') WITH &&);

ALTER TABLE "project_scope_item_assignments"
    ADD CONSTRAINT ck_scope_assignments_volume CHECK (planned_volume IS NULL OR planned_volume > 0);

ALTER TABLE "tasks"
    ADD CONSTRAINT ck_tasks_version CHECK (version>0),
    -- Цепочка привязки и история задач (§5.4 №13, 14, 17, 27).
    ADD CONSTRAINT ck_tasks_single_binding CHECK (num_nonnulls(deal_id,project_id)=1),
    ADD CONSTRAINT ck_tasks_binding_chain CHECK ((scope_item_id IS NULL OR project_period_id IS NOT NULL) AND (project_period_id IS NULL OR project_id IS NOT NULL)),
    ADD CONSTRAINT ck_tasks_volume CHECK (planned_volume IS NULL OR (planned_volume>0 AND work_unit_id IS NOT NULL)),
    ADD CONSTRAINT ck_tasks_cancel_reason CHECK ((status='CANCELLED' AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL AND btrim(cancel_reason)<>'') OR (status<>'CANCELLED' AND cancelled_at IS NULL AND cancel_reason IS NULL)),
    ADD CONSTRAINT ck_tasks_delete_only_assigned CHECK ((deleted_at IS NULL)=(deleted_by_id IS NULL) AND (deleted_at IS NULL OR status='ASSIGNED')),
    ADD CONSTRAINT ck_tasks_accepted CHECK ((status='ACCEPTED')=(accepted_at IS NOT NULL)),
    ADD CONSTRAINT ck_tasks_submitted CHECK (status NOT IN ('ON_REVIEW','REWORK','ACCEPTED') OR submitted_at IS NOT NULL);

ALTER TABLE "task_status_history"
    ADD CONSTRAINT ck_task_history_transition CHECK (from_status IS NULL OR from_status<>to_status);

ALTER TABLE "task_acceptances"
    ADD CONSTRAINT ck_task_acceptances_volume CHECK ((accepted_volume=0 AND work_unit_id IS NULL) OR (accepted_volume>0 AND work_unit_id IS NOT NULL));

ALTER TABLE "events"
    ADD CONSTRAINT ck_events_version CHECK (version>0),
    ADD CONSTRAINT ck_events_single_binding CHECK (num_nonnulls(deal_id,project_id)=1),
    ADD CONSTRAINT ck_events_dates CHECK (ends_at IS NULL OR ends_at>=starts_at),
    ADD CONSTRAINT ck_events_approval CHECK ((approved_by_id IS NULL)=(approved_at IS NULL) AND (status NOT IN ('CONFIRMED','COMPLETED') OR approved_at IS NOT NULL)),
    ADD CONSTRAINT ck_events_cancel_reason CHECK ((status='CANCELLED' AND cancel_reason IS NOT NULL AND btrim(cancel_reason)<>'') OR (status<>'CANCELLED' AND cancel_reason IS NULL));

ALTER TABLE "event_participants"
    ADD CONSTRAINT ck_event_participants_single_person CHECK (num_nonnulls(user_id,employee_id,contact_id)=1),
    ADD CONSTRAINT ck_event_participants_client CHECK ((contact_id IS NULL)=(client_id IS NULL));

ALTER TABLE "communication_channels"
    ADD CONSTRAINT ck_channels_version CHECK (version>0),
    ADD CONSTRAINT ck_channels_single_binding CHECK (num_nonnulls(deal_id,project_id)=1),
    ADD CONSTRAINT ck_channels_address CHECK (coalesce(btrim(external_id),'')<>'' OR coalesce(btrim(url),'')<>''),
    ADD CONSTRAINT ck_channels_url CHECK (url IS NULL OR url ~ '^https://[^[:space:]]+$');

ALTER TABLE "financial_parameter_sets"
    ADD CONSTRAINT ck_fin_params_active_nonzero CHECK (status <> 'ACTIVE' OR (planned_projects_count>0 AND avg_agency_check>0)),
    ADD CONSTRAINT ck_fin_params_values CHECK (version_no>0 AND version>0 AND planned_projects_count>=0 AND avg_agency_check>=0 AND avg_agency_check <> 'NaN'::numeric AND tax_rate BETWEEN 0 AND 1),
    ADD CONSTRAINT ck_fin_params_dates CHECK (effective_to IS NULL OR effective_to>=effective_from),
    ADD CONSTRAINT ck_fin_params_approval CHECK ((approved_by_id IS NULL)=(approved_at IS NULL) AND (status='DRAFT' OR approved_at IS NOT NULL));

ALTER TABLE "admin_expense_items"
    ADD CONSTRAINT ck_admin_expenses_amount CHECK (monthly_amount>=0 AND monthly_amount <> 'NaN'::numeric);

ALTER TABLE "economics_calculations"
    ADD CONSTRAINT ck_economics_single_target CHECK (num_nonnulls(proposal_id,project_period_id)=1),
    ADD CONSTRAINT ck_economics_values CHECK (line_count>=0 AND check_amount>=0 AND tax_rate BETWEEN 0 AND 1 AND planned_projects_count>0 AND avg_agency_check>0 AND planned_revenue>0 AND admin_expenses_total>=0 AND fot_total>=0 AND tax_amount>=0 AND admin_share>=0 AND avg_agency_check<>'NaN'::numeric AND (margin_pct IS NULL OR margin_pct<>'NaN'::numeric) AND check_amount<>'NaN'::numeric AND planned_revenue<>'NaN'::numeric AND admin_expenses_total<>'NaN'::numeric AND fot_total<>'NaN'::numeric AND tax_amount<>'NaN'::numeric AND admin_share<>'NaN'::numeric AND margin<>'NaN'::numeric AND btrim(formula_version)<>''),
    ADD CONSTRAINT ck_economics_zero_check CHECK ((check_amount=0 AND margin_pct IS NULL) OR (check_amount>0 AND margin_pct IS NOT NULL));

ALTER TABLE "economics_fot_lines"
    ADD CONSTRAINT ck_economics_lines_values CHECK (salary>=0 AND planned_projects>=0 AND rate_per_project>=0 AND fixed_share>=0 AND line_total>=0 AND salary<>'NaN'::numeric AND planned_projects<>'NaN'::numeric AND rate_per_project<>'NaN'::numeric AND fixed_share<>'NaN'::numeric AND line_total<>'NaN'::numeric);

ALTER TABLE "expenses"
    ADD CONSTRAINT ck_expenses_currency CHECK (currency ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT ck_expenses_amount CHECK (amount>=0),
    ADD CONSTRAINT ck_expenses_fx_rate CHECK ((currency='KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL) OR (currency<>'KZT' AND fx_rate IS NOT NULL AND fx_rate>0 AND fx_rate<>'NaN'::numeric AND fx_rate_date IS NOT NULL)),
    ADD CONSTRAINT ck_expenses_amount_kzt CHECK (amount_kzt=round(amount*coalesce(fx_rate,1),2) AND amount<>'NaN'::numeric);

-- ─── Частичные индексы ────────────────────────────────────────────────────

-- Уникален БИН юридического лица; ИИН может встречаться у физлица и его ИП.
CREATE UNIQUE INDEX "uq_clients_legal_bin_iin" ON "clients" ("bin_iin")
  WHERE "type" = 'LEGAL_ENTITY' AND "bin_iin" IS NOT NULL;

CREATE UNIQUE INDEX "uq_client_contacts_primary" ON "client_contacts" ("client_id")
  WHERE "is_primary" AND "is_active";

CREATE UNIQUE INDEX uq_accruals_accepted_unit ON accruals(task_acceptance_id) WHERE kind='PER_UNIT' AND status<>'CANCELLED';

-- Детерминированный ключ не заменяет уникальность самого основания.
-- До запуска accruals пустая по предохранителю выше.
CREATE UNIQUE INDEX uq_accruals_salary_month ON accruals(employee_id,accrual_month) WHERE kind='SALARY' AND status<>'CANCELLED';

CREATE UNIQUE INDEX uq_fin_params_active ON financial_parameter_sets(coalesce(direction_id,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE status='ACTIVE';

CREATE UNIQUE INDEX uq_fin_params_version ON financial_parameter_sets(coalesce(direction_id,'00000000-0000-0000-0000-000000000000'::uuid),version_no);

-- ─── Триггеры ─────────────────────────────────────────────────────────────

CREATE TRIGGER "trg_proposals_locked" BEFORE UPDATE OR DELETE ON "proposals"
  FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_change();

CREATE TRIGGER "trg_proposal_items_locked" BEFORE INSERT OR UPDATE OR DELETE ON "proposal_items"
  FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_item_change();

CREATE TRIGGER trg_contract_versions_locked BEFORE UPDATE OR DELETE ON contract_versions
  FOR EACH ROW EXECUTE FUNCTION forbid_locked_contract_version_change();

CREATE TRIGGER trg_contract_items_locked BEFORE INSERT OR UPDATE OR DELETE ON contract_items
  FOR EACH ROW EXECUTE FUNCTION forbid_locked_contract_item_change();

CREATE TRIGGER trg_contracts_signed BEFORE UPDATE OR DELETE ON contracts
  FOR EACH ROW EXECUTE FUNCTION forbid_signed_contract_change();

CREATE TRIGGER trg_assignments_history BEFORE INSERT OR UPDATE OR DELETE ON project_assignments FOR EACH ROW EXECUTE FUNCTION protect_project_assignment_history();

CREATE TRIGGER trg_projects_origin BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION protect_project_origin();

CREATE TRIGGER trg_periods_chain BEFORE INSERT OR UPDATE ON project_periods FOR EACH ROW EXECUTE FUNCTION protect_project_period_chain();

CREATE TRIGGER trg_tasks_lifecycle BEFORE INSERT OR UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION protect_work_task();

CREATE TRIGGER trg_task_history_immutable BEFORE INSERT OR UPDATE OR DELETE ON task_status_history FOR EACH ROW EXECUTE FUNCTION protect_work_history();

CREATE TRIGGER trg_task_acceptances_immutable BEFORE INSERT OR UPDATE OR DELETE ON task_acceptances FOR EACH ROW EXECUTE FUNCTION protect_work_acceptance();

CREATE CONSTRAINT TRIGGER trg_tasks_acceptance_required AFTER INSERT OR UPDATE ON tasks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_work_acceptance_exists();

CREATE TRIGGER trg_events_lifecycle BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION protect_work_event();

CREATE TRIGGER trg_event_participants_open BEFORE INSERT OR UPDATE OR DELETE ON event_participants FOR EACH ROW EXECUTE FUNCTION protect_event_participants();

CREATE TRIGGER trg_channels_origin BEFORE UPDATE ON communication_channels FOR EACH ROW EXECUTE FUNCTION protect_channel_origin();

CREATE TRIGGER trg_fin_params_locked BEFORE UPDATE OR DELETE ON financial_parameter_sets FOR EACH ROW EXECUTE FUNCTION protect_financial_parameters();

CREATE TRIGGER trg_admin_expenses_locked BEFORE INSERT OR UPDATE OR DELETE ON admin_expense_items FOR EACH ROW EXECUTE FUNCTION protect_admin_expenses();

CREATE TRIGGER trg_economics_immutable BEFORE UPDATE OR DELETE ON economics_calculations FOR EACH ROW EXECUTE FUNCTION protect_economics_snapshot();

CREATE TRIGGER trg_economics_lines_immutable BEFORE UPDATE OR DELETE ON economics_fot_lines FOR EACH ROW EXECUTE FUNCTION protect_economics_snapshot();

CREATE TRIGGER trg_accruals_locked BEFORE INSERT OR UPDATE OR DELETE ON accruals FOR EACH ROW EXECUTE FUNCTION protect_accrual();

CREATE CONSTRAINT TRIGGER trg_economics_lines_required AFTER INSERT ON economics_calculations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_economics_lines();

CREATE CONSTRAINT TRIGGER trg_economics_lines_count AFTER INSERT ON economics_fot_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_economics_lines();

CREATE TRIGGER trg_roles_protected BEFORE UPDATE OR DELETE ON "roles"
    FOR EACH ROW EXECUTE FUNCTION protect_roles();

-- ─── Справочные значения ────────────────────────────────────────────────────
-- Без них нельзя начать работу: роль в проекте, причина отказа и направление обязательны.
-- Дальше справочники ведут в CRM, а правила кода опираются на коды значений.

-- Роль в проекте и специализация, которая для неё нужна, имеют одинаковый код
INSERT INTO "specializations" ("id", "code", "name") VALUES
    (gen_random_uuid(), 'TARGETOLOGIST', 'Таргетолог'),
    (gen_random_uuid(), 'SMM', 'SMM'),
    (gen_random_uuid(), 'DESIGNER', 'Дизайнер'),
    (gen_random_uuid(), 'VIDEOGRAPHER', 'Видеограф'),
    (gen_random_uuid(), 'VIDEO_EDITOR', 'Монтажёр'),
    (gen_random_uuid(), 'WEB_DEVELOPER', 'Сайтолог');

INSERT INTO "project_roles" ("id", "code", "name", "sort_order", "specialization_id", "updated_at")
SELECT gen_random_uuid(), r.code, r.name, r.sort_order, s."id", CURRENT_TIMESTAMP
FROM (VALUES
    ('OPERATIONS_MARKETER', 'Операционный маркетолог', 10),
    ('TEAM_LEAD', 'Тимлид', 20),
    ('TARGETOLOGIST', 'Таргетолог', 30),
    ('SMM', 'SMM-специалист', 40),
    ('DESIGNER', 'Дизайнер', 50),
    ('VIDEOGRAPHER', 'Видеограф', 60),
    ('VIDEO_EDITOR', 'Монтажёр', 70),
    ('WEB_DEVELOPER', 'Сайтолог', 80)
) AS r(code, name, sort_order)
LEFT JOIN "specializations" s ON s."code" = r.code;

INSERT INTO "work_units" ("id", "code", "name", "sort_order", "updated_at") VALUES
    (gen_random_uuid(), 'POST', 'Пост', 10, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'REELS', 'Reels', 20, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'STORY', 'Сторис', 30, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'CREATIVE', 'Креатив', 40, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'AD_CAMPAIGN', 'Рекламная кампания', 50, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'SHOOTING_DAY', 'Съёмочный день', 60, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'MANAGEMENT_MONTH', 'Месяц ведения', 70, CURRENT_TIMESTAMP);

-- Причина отказа обязательна, поэтому список не может быть пустым. Опер. директор его дополнит
INSERT INTO "deal_loss_reasons" ("id", "code", "name", "sort_order", "updated_at") VALUES
    (gen_random_uuid(), 'TOO_EXPENSIVE', 'Дорого', 10, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'NO_BUDGET', 'Нет бюджета', 20, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'COMPETITOR', 'Выбрал другого подрядчика', 30, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'NO_RESPONSE', 'Перестал отвечать', 40, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'POSTPONED', 'Отложил решение', 50, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'NOT_TARGET', 'Нецелевая заявка', 60, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'OTHER', 'Другое', 70, CURRENT_TIMESTAMP);

INSERT INTO "prolongation_refusal_reasons" ("id", "code", "name", "sort_order", "updated_at") VALUES
    (gen_random_uuid(), 'RESULTS', 'Не устроил результат', 10, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOO_EXPENSIVE', 'Дорого', 20, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'NO_BUDGET', 'Нет бюджета', 30, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'COMPETITOR', 'Ушёл к другому подрядчику', 40, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'IN_HOUSE', 'Нанял своих специалистов', 50, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'BUSINESS_CLOSED', 'Закрыл проект или бизнес', 60, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'OTHER', 'Другое', 70, CURRENT_TIMESTAMP);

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

-- ─── Роли CRM (ADR-26) ──────────────────────────────────────────────────────
-- Системные роли не меняются, их права — в коде (access/policy/system-roles.ts). Остальные —
-- роли по умолчанию: компания настраивает их в CRM. Менеджер по продажам и юрист — в архиве
-- и без прав, пока их доступ не согласован (§19.1 №26 плана ТЗ №1).
INSERT INTO "roles" (
    "id", "code", "name", "description", "is_system", "direction_mode", "is_active", "sort_order", "updated_at"
)
SELECT gen_random_uuid(), r.code, r.name, r.description, r.is_system,
       r.direction_mode::"RoleDirectionMode", r.is_active, r.sort_order, CURRENT_TIMESTAMP
FROM (VALUES
    ('ADMIN', 'Администратор',
     'Учётные записи тимлидов, маркетологов и исполнителей. Сделок и денег не видит.',
     true, 'ALL', true, 10),
    ('CEO', 'CEO',
     'Видит всё. Согласует договоры, управляет учётными записями РОП и финансов.',
     true, 'ALL', true, 20),
    ('OPERATIONS_DIRECTOR', 'Операционный директор',
     'То же, что CEO, а также справочники и ставки.',
     true, 'ALL', true, 30),
    ('SALES_HEAD', 'РОП',
     'Свои сделки, их себестоимость и маржа, своя мотивация.',
     false, 'ON_ASSIGNMENT', true, 40),
    ('SALES', 'Менеджер по продажам',
     'Доступ ещё не согласован.',
     false, 'ALL', false, 50),
    ('OPERATIONS_MARKETER', 'Операционный маркетолог',
     'Свои проекты: команда и задачи.',
     false, 'ON_ASSIGNMENT', true, 60),
    ('TEAM_LEAD', 'Тимлид',
     'Свои проекты и задачи, загрузка и контакты своей команды.',
     false, 'ON_ASSIGNMENT', true, 70),
    ('PERFORMER', 'Исполнитель',
     'Свои проекты, задачи и начисления.',
     false, 'ON_ASSIGNMENT', true, 80),
    ('FINANCIER', 'Финансист',
     'Суммы сделок, договоры, начисления, счета и оплаты: просмотр.',
     false, 'ALL', true, 90),
    ('ACCOUNTANT', 'Бухгалтер',
     'То же, что финансист, а также подписание договоров.',
     false, 'ALL', true, 100),
    ('LAWYER', 'Юрист',
     'Доступ ещё не согласован.',
     false, 'ALL', false, 110)
) AS r(code, name, description, is_system, direction_mode, is_active, sort_order);

-- Права ролей по умолчанию: ресурс и уровень каталога доступа (access/policy/access-catalog.ts)
-- в области. Совпадают с прежней матрицей ROLE_GRANTS: это проверяет role-defaults.int-spec.ts
INSERT INTO "role_grants" ("role_id", "resource", "level", "scope")
SELECT r."id", g.resource, g.level, g.scope::"AccessScope"
FROM (VALUES
    -- У каждой роли: справочники, каталог с ценами, ФИО и специализации сотрудников
    ('SALES_HEAD', 'references', 'READ', 'ALL'),
    ('SALES_HEAD', 'catalog', 'READ', 'ALL'),
    ('SALES_HEAD', 'employees', 'READ', 'ALL'),
    ('OPERATIONS_MARKETER', 'references', 'READ', 'ALL'),
    ('OPERATIONS_MARKETER', 'catalog', 'READ', 'ALL'),
    ('OPERATIONS_MARKETER', 'employees', 'READ', 'ALL'),
    ('TEAM_LEAD', 'references', 'READ', 'ALL'),
    ('TEAM_LEAD', 'catalog', 'READ', 'ALL'),
    ('TEAM_LEAD', 'employees', 'READ', 'ALL'),
    ('PERFORMER', 'references', 'READ', 'ALL'),
    ('PERFORMER', 'catalog', 'READ', 'ALL'),
    ('PERFORMER', 'employees', 'READ', 'ALL'),
    ('FINANCIER', 'references', 'READ', 'ALL'),
    ('FINANCIER', 'catalog', 'READ', 'ALL'),
    ('FINANCIER', 'employees', 'READ', 'ALL'),
    ('ACCOUNTANT', 'references', 'READ', 'ALL'),
    ('ACCOUNTANT', 'catalog', 'READ', 'ALL'),
    ('ACCOUNTANT', 'employees', 'READ', 'ALL'),
    -- И задачи, которые пользователь поставил или получил
    ('SALES_HEAD', 'tasks', 'WORK', 'PARTICIPANT'),
    ('SALES_HEAD', 'deal_tasks', 'READ', 'PARTICIPANT'),
    ('OPERATIONS_MARKETER', 'tasks', 'WORK', 'PARTICIPANT'),
    ('OPERATIONS_MARKETER', 'deal_tasks', 'READ', 'PARTICIPANT'),
    ('TEAM_LEAD', 'tasks', 'WORK', 'PARTICIPANT'),
    ('TEAM_LEAD', 'deal_tasks', 'READ', 'PARTICIPANT'),
    ('PERFORMER', 'tasks', 'WORK', 'PARTICIPANT'),
    ('PERFORMER', 'deal_tasks', 'READ', 'PARTICIPANT'),
    ('FINANCIER', 'tasks', 'WORK', 'PARTICIPANT'),
    ('FINANCIER', 'deal_tasks', 'READ', 'PARTICIPANT'),
    ('ACCOUNTANT', 'tasks', 'WORK', 'PARTICIPANT'),
    ('ACCOUNTANT', 'deal_tasks', 'READ', 'PARTICIPANT'),

    -- РОП: свои сделки с себестоимостью и маржой, своя мотивация
    ('SALES_HEAD', 'clients', 'WRITE', 'RESPONSIBLE'),
    ('SALES_HEAD', 'client_requisites', 'READ', 'RESPONSIBLE'),
    ('SALES_HEAD', 'deals', 'WRITE', 'RESPONSIBLE'),
    ('SALES_HEAD', 'deal_finance', 'READ', 'RESPONSIBLE'),
    ('SALES_HEAD', 'contracts', 'READ', 'RESPONSIBLE'),
    ('SALES_HEAD', 'compensation', 'READ', 'SELF'),
    ('SALES_HEAD', 'accruals', 'BASIS', 'SELF'),

    -- Опер. маркетолог: свои проекты, команда и задачи, стратсессии
    ('OPERATIONS_MARKETER', 'clients', 'READ', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'contracts', 'SCOPE', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'projects', 'READ', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'project_scope', 'FULL', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'project_periods', 'ALLOWED', 'RESPONSIBLE'),
    ('OPERATIONS_MARKETER', 'prolongation', 'WRITE', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'tasks', 'READ', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'task_create', 'ALLOWED', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'task_assign_marketing', 'ALLOWED', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'events', 'READ', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'strategy_sessions', 'ALLOWED', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'team', 'READ', 'ASSIGNED'),
    ('OPERATIONS_MARKETER', 'employee_contacts', 'READ', 'ASSIGNED'),

    -- Тимлид: свои проекты и задачи, распределение, загрузка и контакты своей команды
    ('TEAM_LEAD', 'clients', 'READ', 'ASSIGNED'),
    ('TEAM_LEAD', 'contracts', 'SCOPE', 'ASSIGNED'),
    ('TEAM_LEAD', 'projects', 'READ', 'ASSIGNED'),
    ('TEAM_LEAD', 'project_distribution', 'WRITE', 'ALL'),
    ('TEAM_LEAD', 'project_scope', 'FULL', 'ASSIGNED'),
    ('TEAM_LEAD', 'project_periods', 'ALLOWED', 'RESPONSIBLE'),
    ('TEAM_LEAD', 'prolongation', 'WRITE', 'ASSIGNED'),
    ('TEAM_LEAD', 'tasks', 'READ', 'ASSIGNED'),
    ('TEAM_LEAD', 'task_create', 'ALLOWED', 'ASSIGNED'),
    ('TEAM_LEAD', 'task_assign_members', 'ALLOWED', 'ASSIGNED'),
    ('TEAM_LEAD', 'events', 'READ', 'ASSIGNED'),
    ('TEAM_LEAD', 'team', 'READ', 'TEAM'),
    ('TEAM_LEAD', 'workload', 'READ', 'TEAM'),
    ('TEAM_LEAD', 'employee_contacts', 'READ', 'TEAM'),

    -- Исполнитель: свои проекты, задачи и начисления
    ('PERFORMER', 'clients', 'MINIMAL', 'ASSIGNED'),
    ('PERFORMER', 'contracts', 'SCOPE', 'ASSIGNED'),
    ('PERFORMER', 'projects', 'READ', 'ASSIGNED'),
    ('PERFORMER', 'project_scope', 'OWN', 'ASSIGNED'),
    ('PERFORMER', 'task_create', 'ALLOWED', 'ASSIGNED'),
    ('PERFORMER', 'task_assign_by_project_role', 'ALLOWED', 'ASSIGNED'),
    ('PERFORMER', 'events', 'READ', 'PARTICIPANT'),
    ('PERFORMER', 'team', 'READ', 'ASSIGNED'),
    ('PERFORMER', 'accruals', 'READ', 'SELF'),

    -- Финансист: суммы сделок, договоры, начисления, счета и оплаты — просмотр
    ('FINANCIER', 'clients', 'MINIMAL', 'ALL'),
    ('FINANCIER', 'client_requisites', 'READ', 'ALL'),
    ('FINANCIER', 'deals', 'AMOUNT', 'ALL'),
    ('FINANCIER', 'contracts', 'READ', 'ALL'),
    ('FINANCIER', 'projects', 'LINK', 'ALL'),
    ('FINANCIER', 'accruals', 'BASIS', 'ALL'),
    ('FINANCIER', 'invoices', 'READ', 'ALL'),

    -- Бухгалтер: то же, что финансист, а также номер и подписание договоров
    ('ACCOUNTANT', 'clients', 'MINIMAL', 'ALL'),
    ('ACCOUNTANT', 'client_requisites', 'READ', 'ALL'),
    ('ACCOUNTANT', 'deals', 'AMOUNT', 'ALL'),
    ('ACCOUNTANT', 'contracts', 'READ', 'ALL'),
    ('ACCOUNTANT', 'contract_registration', 'ALLOWED', 'ALL'),
    ('ACCOUNTANT', 'projects', 'LINK', 'ALL'),
    ('ACCOUNTANT', 'accruals', 'BASIS', 'ALL'),
    ('ACCOUNTANT', 'invoices', 'READ', 'ALL')
) AS g(role, resource, level, scope)
JOIN "roles" r ON r."code" = g.role;
