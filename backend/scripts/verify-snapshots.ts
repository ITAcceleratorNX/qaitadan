/**
 * Acceptance proof for TZ:
 * changing catalog prices/rates must NOT change project snapshots.
 *
 * Run: npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/verify-snapshots.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const project = await prisma.project.findUnique({
    where: { code: 'DEMO-SNAPSHOT' },
    include: {
      projectServices: true,
      projectPackages: true,
      assignments: true,
    },
  });

  if (!project || project.projectServices.length === 0) {
    throw new Error(
      'Demo project DEMO-SNAPSHOT not found. Run: npx prisma db seed',
    );
  }

  const snapService = project.projectServices[0];
  const snapPackage = project.projectPackages[0];
  const snapAssign = project.assignments[0];

  const before = {
    serviceUnit: snapService.unitPrice.toString(),
    packagePrice: snapPackage?.price.toString(),
    rate: snapAssign?.rateSnapshot?.toString(),
  };

  if (snapService.serviceId) {
    await prisma.service.update({
      where: { id: snapService.serviceId },
      data: { unitPrice: Number(snapService.unitPrice) + 50000 },
    });
  }
  if (snapPackage?.packageId) {
    await prisma.package.update({
      where: { id: snapPackage.packageId },
      data: { price: Number(snapPackage.price) + 100000 },
    });
  }
  if (snapAssign?.employeeId) {
    await prisma.employee.update({
      where: { id: snapAssign.employeeId },
      data: { baseRate: Number(snapAssign.rateSnapshot ?? 0) + 75000 },
    });
  }

  const afterProject = await prisma.project.findUniqueOrThrow({
    where: { code: 'DEMO-SNAPSHOT' },
    include: {
      projectServices: true,
      projectPackages: true,
      assignments: true,
    },
  });

  const after = {
    serviceUnit: afterProject.projectServices[0].unitPrice.toString(),
    packagePrice: afterProject.projectPackages[0]?.price.toString(),
    rate: afterProject.assignments[0]?.rateSnapshot?.toString(),
  };

  const ok =
    before.serviceUnit === after.serviceUnit &&
    before.packagePrice === after.packagePrice &&
    before.rate === after.rate;

  console.log('Catalog prices were increased.');
  console.log('Snapshots before:', before);
  console.log('Snapshots after: ', after);

  if (!ok) {
    throw new Error('FAIL: project snapshots changed after catalog update');
  }

  console.log('PASS: snapshots unchanged (TZ criterion #6)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
