/*
  Warnings:

  - Added the required column `name` to the `package_items` table without a default value. This is not possible if the table is not empty.
  - Added the required column `unit_price` to the `package_items` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updated_at` to the `package_items` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ServiceType" AS ENUM ('MONTHLY', 'ONE_TIME');

-- CreateEnum
CREATE TYPE "PackageItemSource" AS ENUM ('CATALOG', 'MANUAL');

-- CreateEnum
CREATE TYPE "EmployeeCategory" AS ENUM ('STAFF', 'FREELANCER');

-- DropForeignKey
ALTER TABLE "package_items" DROP CONSTRAINT "package_items_service_id_fkey";

-- DropIndex
DROP INDEX "package_items_package_id_service_id_key";

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "base_rate" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "category" "EmployeeCategory" NOT NULL DEFAULT 'STAFF',
ADD COLUMN     "rate_unit" TEXT NOT NULL DEFAULT 'месяц';

-- AlterTable
ALTER TABLE "package_items" ADD COLUMN     "name" TEXT NOT NULL,
ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "source" "PackageItemSource" NOT NULL DEFAULT 'CATALOG',
ADD COLUMN     "unit_price" DECIMAL(14,2) NOT NULL,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "work_scope" TEXT,
ALTER COLUMN "service_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "project_assignments" ADD COLUMN     "rate_snapshot" DECIMAL(14,2),
ADD COLUMN     "rate_unit_snapshot" TEXT;

-- AlterTable
ALTER TABLE "services" ADD COLUMN     "billing_unit" TEXT NOT NULL DEFAULT 'месяц',
ADD COLUMN     "type" "ServiceType" NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "work_scope" TEXT;

-- CreateTable
CREATE TABLE "specializations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "specializations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_specializations" (
    "employee_id" UUID NOT NULL,
    "specialization_id" UUID NOT NULL,

    CONSTRAINT "employee_specializations_pkey" PRIMARY KEY ("employee_id","specialization_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "specializations_name_key" ON "specializations"("name");

-- CreateIndex
CREATE INDEX "employees_is_active_idx" ON "employees"("is_active");

-- CreateIndex
CREATE INDEX "employees_category_idx" ON "employees"("category");

-- CreateIndex
CREATE INDEX "employees_full_name_idx" ON "employees"("full_name");

-- CreateIndex
CREATE INDEX "package_items_package_id_idx" ON "package_items"("package_id");

-- CreateIndex
CREATE INDEX "packages_is_active_idx" ON "packages"("is_active");

-- CreateIndex
CREATE INDEX "packages_name_idx" ON "packages"("name");

-- CreateIndex
CREATE INDEX "services_is_active_idx" ON "services"("is_active");

-- CreateIndex
CREATE INDEX "services_name_idx" ON "services"("name");

-- AddForeignKey
ALTER TABLE "package_items" ADD CONSTRAINT "package_items_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_specializations" ADD CONSTRAINT "employee_specializations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_specializations" ADD CONSTRAINT "employee_specializations_specialization_id_fkey" FOREIGN KEY ("specialization_id") REFERENCES "specializations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
