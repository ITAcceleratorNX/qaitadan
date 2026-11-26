-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "manager_user_id" UUID;

-- AlterTable
ALTER TABLE "packages" ADD COLUMN     "responsible_user_id" UUID;

-- AlterTable
ALTER TABLE "services" ADD COLUMN     "responsible_user_id" UUID;

-- CreateIndex
CREATE INDEX "employees_manager_user_id_idx" ON "employees"("manager_user_id");

-- CreateIndex
CREATE INDEX "packages_responsible_user_id_idx" ON "packages"("responsible_user_id");

-- CreateIndex
CREATE INDEX "services_responsible_user_id_idx" ON "services"("responsible_user_id");

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_responsible_user_id_fkey" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "packages" ADD CONSTRAINT "packages_responsible_user_id_fkey" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_manager_user_id_fkey" FOREIGN KEY ("manager_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
