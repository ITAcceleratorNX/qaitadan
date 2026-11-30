-- ТЗ №1, миграция 4 «identity» (§8.1 плана, PR-1):
--   * у пользователя может быть несколько ролей: users.role -> user_roles;
--   * сотрудник может быть связан с учётной записью: employees.user_id;
--   * email уникален без учёта регистра (SEC-12).
--
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid, ban-drop-column
-- До запуска, §8.2 плана: система не развёрнута, таблицы маленькие, короткие блокировки допустимы.
-- users.role удаляется после переноса в user_roles, клиентов старой схемы нет.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Адреса, которые отличаются только регистром, автоматически объединять нельзя:
-- это могут быть разные люди. Миграция останавливается до любых изменений.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "users" GROUP BY lower(btrim("email")) HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'users contain emails that differ only by case or spaces: resolve duplicates before migrating';
  END IF;
END $$;

-- Роли: перенос, затем удаление старой колонки
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "granted_by_id" UUID,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role")
);

CREATE INDEX "ix_user_roles_granted_by_id" ON "user_roles"("granted_by_id");

ALTER TABLE "user_roles" ADD CONSTRAINT "fk_user_roles_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_roles" ADD CONSTRAINT "fk_user_roles_granted_by_id" FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "user_roles" ("user_id", "role")
SELECT "id", "role" FROM "users";

ALTER TABLE "users" DROP COLUMN "role";

-- Email хранится в нижнем регистре, поэтому обычный UNIQUE(email) работает без учёта регистра
UPDATE "users" SET "email" = lower(btrim("email"))
WHERE "email" <> lower(btrim("email"));

ALTER TABLE "users" ADD CONSTRAINT "ck_users_email_normalized" CHECK ("email" = lower(btrim("email")));

-- Связь сотрудника с учётной записью: один сотрудник — не больше одного пользователя
ALTER TABLE "employees" ADD COLUMN "user_id" UUID;

CREATE UNIQUE INDEX "uq_employees_user_id" ON "employees"("user_id");

ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
