import {
  EmployeeCategory,
  PackageItemSource,
  PrismaClient,
  Role,
  ServiceType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const email = (
    process.env.ADMIN_EMAIL || 'admin@qaitadan.local'
  ).toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin123!';
  const fullName = process.env.ADMIN_FULL_NAME || 'Айбек Касымов';
  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.user.upsert({
    where: { email },
    update: {
      passwordHash,
      fullName,
      role: Role.ADMIN,
      isActive: true,
    },
    create: {
      email,
      passwordHash,
      fullName,
      role: Role.ADMIN,
      isActive: true,
    },
  });

  const opsHash = await bcrypt.hash('OpsDirector1!', 12);
  await prisma.user.upsert({
    where: { email: 'ops@qaitadan.local' },
    update: {
      passwordHash: opsHash,
      fullName: 'Дана Ермекова',
      role: Role.OPERATIONS_DIRECTOR,
      isActive: true,
    },
    create: {
      email: 'ops@qaitadan.local',
      passwordHash: opsHash,
      fullName: 'Дана Ермекова',
      role: Role.OPERATIONS_DIRECTOR,
      isActive: true,
    },
  });

  const salesHash = await bcrypt.hash('SalesUser1!', 12);
  await prisma.user.upsert({
    where: { email: 'sales@qaitadan.local' },
    update: {
      passwordHash: salesHash,
      fullName: 'Нурлан Садыков',
      role: Role.SALES,
      isActive: true,
    },
    create: {
      email: 'sales@qaitadan.local',
      passwordHash: salesHash,
      fullName: 'Нурлан Садыков',
      role: Role.SALES,
      isActive: true,
    },
  });

  const service = await prisma.service.upsert({
    where: { code: 'SMM_MONTHLY' },
    update: {
      name: 'SMM-ведение',
      description: 'Ведение соцсетей',
      type: ServiceType.MONTHLY,
      billingUnit: 'месяц',
      workScope: '8 Reels в месяц',
      unitPrice: 150000,
      isActive: true,
    },
    create: {
      code: 'SMM_MONTHLY',
      name: 'SMM-ведение',
      description: 'Ведение соцсетей',
      type: ServiceType.MONTHLY,
      billingUnit: 'месяц',
      workScope: '8 Reels в месяц',
      unitPrice: 150000,
      isActive: true,
    },
  });

  let pkg = await prisma.package.findUnique({ where: { code: 'START_SMM' } });
  if (!pkg) {
    pkg = await prisma.package.create({
      data: {
        code: 'START_SMM',
        name: 'Старт SMM',
        description: 'Демо-пакет',
        price: 400000,
        isActive: true,
        items: {
          create: [
            {
              source: PackageItemSource.CATALOG,
              serviceId: service.id,
              name: 'SMM-ведение (в пакете)',
              workScope: '10 Reels в месяц',
              quantity: 1,
              unitPrice: 160000,
              sortOrder: 0,
            },
            {
              source: PackageItemSource.MANUAL,
              name: 'Настройка кабинета',
              workScope: 'разово',
              quantity: 1,
              unitPrice: 50000,
              sortOrder: 1,
            },
          ],
        },
      },
    });
  }

  const smmSpec = await prisma.specialization.upsert({
    where: { name: 'SMM' },
    update: {},
    create: { name: 'SMM' },
  });
  const contentSpec = await prisma.specialization.upsert({
    where: { name: 'Контент' },
    update: {},
    create: { name: 'Контент' },
  });

  let employee = await prisma.employee.findFirst({
    where: { fullName: 'Айгуль Нурланова' },
  });
  if (!employee) {
    employee = await prisma.employee.create({
      data: {
        fullName: 'Айгуль Нурланова',
        category: EmployeeCategory.STAFF,
        position: 'SMM-специалист',
        baseRate: 250000,
        rateUnit: 'месяц',
        isActive: true,
        managerUserId: admin.id,
        specializations: {
          create: [
            { specializationId: smmSpec.id },
            { specializationId: contentSpec.id },
          ],
        },
      },
    });
  }

  let designer = await prisma.employee.findFirst({
    where: { fullName: 'Ерлан Беков' },
  });
  if (!designer) {
    designer = await prisma.employee.create({
      data: {
        fullName: 'Ерлан Беков',
        category: EmployeeCategory.FREELANCER,
        position: 'Дизайнер',
        baseRate: 180000,
        rateUnit: 'проект',
        isActive: true,
        managerUserId: admin.id,
        specializations: {
          create: [{ specializationId: contentSpec.id }],
        },
      },
    });
  }

  await prisma.service.update({
    where: { id: service.id },
    data: {
      responsibleEmployeeId: employee.id,
      validFrom: new Date('2026-01-01'),
      validTo: new Date('2026-12-31'),
    },
  });
  await prisma.package.update({
    where: { id: pkg.id },
    data: {
      responsibleEmployeeId: designer.id,
      validFrom: new Date('2026-03-01'),
      validTo: new Date('2026-09-30'),
    },
  });

  // Snapshot demo: project line + assignment must stay frozen when catalog changes
  let client = await prisma.client.findFirst({
    where: { name: 'Demo Client Qaitadan' },
  });
  if (!client) {
    client = await prisma.client.create({
      data: {
        name: 'Demo Client Qaitadan',
        createdById: admin.id,
      },
    });
  }

  let project = await prisma.project.findUnique({
    where: { code: 'DEMO-SNAPSHOT' },
  });
  if (!project) {
    project = await prisma.project.create({
      data: {
        code: 'DEMO-SNAPSHOT',
        name: 'Демо-проект (снимки цен)',
        clientId: client.id,
        createdById: admin.id,
        projectServices: {
          create: {
            serviceId: service.id,
            nameSnapshot: 'SMM-ведение',
            quantity: 1,
            unitPrice: 150000,
            totalPrice: 150000,
          },
        },
        assignments: {
          create: {
            employeeId: employee.id,
            roleLabel: 'SMM',
            rateSnapshot: 250000,
            rateUnitSnapshot: 'месяц',
          },
        },
        projectPackages: {
          create: {
            packageId: pkg.id,
            nameSnapshot: 'Старт SMM',
            price: 400000,
            quantity: 1,
            totalPrice: 400000,
          },
        },
      },
    });
  }

  console.log('Seed complete:');
  console.log(`  admin: ${admin.email} / ${password}`);
  console.log('  ops:   ops@qaitadan.local / OpsDirector1!');
  console.log('  sales: sales@qaitadan.local / SalesUser1!');
  console.log(`  demo service: ${service.code}`);
  console.log(`  demo package: ${pkg.code}`);
  console.log(`  demo project snapshots: ${project.code}`);
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
