-- Add validity period for catalog cards (services / packages)

ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "valid_from" DATE;
ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "valid_to" DATE;

ALTER TABLE "packages" ADD COLUMN IF NOT EXISTS "valid_from" DATE;
ALTER TABLE "packages" ADD COLUMN IF NOT EXISTS "valid_to" DATE;
