-- Switch service/package responsibility from CRM users (roles) to employees (people)

ALTER TABLE "services" DROP CONSTRAINT IF EXISTS "services_responsible_user_id_fkey";
ALTER TABLE "packages" DROP CONSTRAINT IF EXISTS "packages_responsible_user_id_fkey";

DROP INDEX IF EXISTS "services_responsible_user_id_idx";
DROP INDEX IF EXISTS "packages_responsible_user_id_idx";

ALTER TABLE "services" DROP COLUMN IF EXISTS "responsible_user_id";
ALTER TABLE "packages" DROP COLUMN IF EXISTS "responsible_user_id";

ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "responsible_employee_id" UUID;
ALTER TABLE "packages" ADD COLUMN IF NOT EXISTS "responsible_employee_id" UUID;

CREATE INDEX IF NOT EXISTS "services_responsible_employee_id_idx" ON "services"("responsible_employee_id");
CREATE INDEX IF NOT EXISTS "packages_responsible_employee_id_idx" ON "packages"("responsible_employee_id");

ALTER TABLE "services"
  ADD CONSTRAINT "services_responsible_employee_id_fkey"
  FOREIGN KEY ("responsible_employee_id") REFERENCES "employees"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "packages"
  ADD CONSTRAINT "packages_responsible_employee_id_fkey"
  FOREIGN KEY ("responsible_employee_id") REFERENCES "employees"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
