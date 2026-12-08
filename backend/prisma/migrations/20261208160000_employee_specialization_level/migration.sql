SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Existing qualifications remain linked; their optional level is unknown.
ALTER TABLE "employee_specializations"
  ADD COLUMN "level" "CapacityLevel";

ALTER TABLE "employees"
  ADD COLUMN "is_project_performer" BOOLEAN NOT NULL DEFAULT true;

-- Legacy profiles without qualifications or open assignments are administrative.
UPDATE "employees" AS e
SET "is_project_performer" = false
WHERE NOT EXISTS (
  SELECT 1 FROM "employee_specializations" AS es
  WHERE es."employee_id" = e."id"
) AND NOT EXISTS (
  SELECT 1 FROM "project_assignments" AS pa
  WHERE pa."employee_id" = e."id" AND pa."end_reason" IS NULL
);
