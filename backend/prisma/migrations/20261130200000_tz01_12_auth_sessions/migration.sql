-- ТЗ №1, миграция 12 «auth_sessions» (§8.1 и §12.2 плана, PR-0g):
--   * auth_sessions: сессии с refresh-токеном, которые можно отозвать (SEC-6);
--   * auth_throttles: счётчики попыток входа, общие для всех экземпляров (SEC-4);
--   * одноразовые пароли со сроком действия и время последнего входа;
--   * события безопасности и IP-адрес в журнале изменений.
--
-- Только добавление: данные существующих таблиц не меняются.
--
-- squawk-ignore-file require-concurrent-index-creation
-- Индексы создаются на новых пустых таблицах.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- События безопасности. Порядок значений не важен: по нему не сортируют.
ALTER TYPE "AuditAction" ADD VALUE 'LOGIN' AFTER 'STATUS_CHANGE';
ALTER TYPE "AuditAction" ADD VALUE 'LOGIN_FAILED' AFTER 'LOGIN';
ALTER TYPE "AuditAction" ADD VALUE 'LOGOUT' AFTER 'LOGIN_FAILED';
ALTER TYPE "AuditAction" ADD VALUE 'SESSION_REUSE_DETECTED' AFTER 'LOGOUT';
ALTER TYPE "AuditAction" ADD VALUE 'PASSWORD_CHANGE' AFTER 'SESSION_REUSE_DETECTED';
ALTER TYPE "AuditAction" ADD VALUE 'PASSWORD_RESET' AFTER 'PASSWORD_CHANGE';

ALTER TABLE "audit_log" ADD COLUMN "ip" VARCHAR(45);

ALTER TABLE "users"
    ADD COLUMN "last_login_at" TIMESTAMPTZ(3),
    ADD COLUMN "temporary_password_expires_at" TIMESTAMPTZ(3);

CREATE TYPE "SessionRevokeReason" AS ENUM ('LOGOUT', 'LOGOUT_ALL', 'PASSWORD_CHANGED', 'PASSWORD_RESET', 'USER_DEACTIVATED', 'PRIVILEGED_ROLE_GRANTED', 'TOKEN_REUSE');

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

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_auth_sessions_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ck_auth_sessions_expires_after_created" CHECK ("expires_at" > "created_at"),
    CONSTRAINT "ck_auth_sessions_rotation" CHECK (("rotated_at" IS NULL) = ("previous_token_hash" IS NULL)),
    CONSTRAINT "ck_auth_sessions_revocation" CHECK (("revoked_at" IS NULL) = ("revoked_reason" IS NULL))
);

CREATE INDEX "ix_auth_sessions_user_id_revoked_at" ON "auth_sessions"("user_id", "revoked_at");

CREATE INDEX "ix_auth_sessions_expires_at" ON "auth_sessions"("expires_at");

CREATE TABLE "auth_throttles" (
    "key" VARCHAR(100) NOT NULL,
    "attempts" INTEGER NOT NULL,
    "blocked_until" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "auth_throttles_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "ck_auth_throttles_attempts" CHECK ("attempts" >= 0)
);

CREATE INDEX "ix_auth_throttles_expires_at" ON "auth_throttles"("expires_at");
