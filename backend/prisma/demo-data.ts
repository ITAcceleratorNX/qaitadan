import {
  EmployeeCategory,
  PackageItemSource,
  PaymentScheme,
  type Prisma,
  type PrismaClient,
  Role,
  ServiceType,
  type User,
} from '@prisma/client';
import { hashPassword } from '../src/platform/security/password';
import {
  DEMO_EMAIL_DOMAIN,
  type SeedEnv,
  assertDemoDatabase,
  assertDemoSeedAllowed,
  readDemoCredentials,
} from './demo-guards';

/**
 * Демо-данные для локальной разработки и CI (ADR-10, SEC-9).
 *
 * Обязательные для системы справочники создают миграции, а не seed.
 * Все функции только СОЗДАЮТ недостающее и никогда не обновляют существующее:
 * повторный запуск не сбрасывает пароли и не затирает правки разработчика.
 */

async function ensureUser(
  prisma: PrismaClient,
  user: {
    email: string;
    fullName: string;
    role: Role;
    /** Коды направлений, если они нужны этой роли. */
    directions?: readonly string[];
    password: string;
  },
): Promise<User> {
  const { password, role, directions = [], ...data } = user;
  const existing = await prisma.user.findUnique({
    where: { email: data.email },
  });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      ...data,
      passwordHash: await hashPassword(password),
      roles: {
        create: {
          role,
          directions: {
            create: directions.map((code) => ({
              direction: { connect: { code } },
            })),
          },
        },
      },
    },
  });
}

async function ensureEmployee(
  prisma: PrismaClient,
  employee: {
    fullName: string;
    category: EmployeeCategory;
    position: string;
    email: string;
    phone: string;
    managerUserId: string | null;
    specializations: readonly string[];
    /** Коды направлений. */
    directions: readonly string[];
    paymentTerm: Pick<
      Prisma.PaymentTermUncheckedCreateInput,
      'scheme' | 'fixedAmount' | 'perProjectAmount'
    >;
  },
) {
  const existing = await prisma.employee.findFirst({
    where: { fullName: employee.fullName },
  });
  if (existing) return existing;
  const { specializations, directions, paymentTerm, ...data } = employee;
  return prisma.employee.create({
    data: {
      ...data,
      paymentTerms: {
        create: { ...paymentTerm, validFrom: new Date('2026-01-01') },
      },
      directions: {
        create: directions.map((code) => ({
          direction: { connect: { code } },
        })),
      },
      specializations: {
        create: specializations.map((name) => ({
          specialization: {
            connectOrCreate: { where: { name }, create: { name } },
          },
        })),
      },
    },
  });
}

async function ensureCatalog(
  prisma: PrismaClient,
  responsible: { serviceEmployeeId: string; packageEmployeeId: string },
) {
  const service =
    (await prisma.service.findUnique({ where: { code: 'SMM_MONTHLY' } })) ??
    (await prisma.service.create({
      data: {
        code: 'SMM_MONTHLY',
        name: 'SMM-ведение',
        description: 'Ведение соцсетей',
        type: ServiceType.MONTHLY,
        billingUnit: 'месяц',
        workScope: '8 Reels в месяц',
        workUnit: { connect: { code: 'REELS' } },
        baseVolume: '8',
        unitPrice: '150000.00',
        responsibleEmployee: { connect: { id: responsible.serviceEmployeeId } },
        validFrom: new Date('2026-01-01'),
        validTo: new Date('2026-12-31'),
      },
    }));

  const pkg =
    (await prisma.package.findUnique({ where: { code: 'START_SMM' } })) ??
    (await prisma.package.create({
      data: {
        code: 'START_SMM',
        name: 'Старт SMM',
        description: 'Демо-пакет',
        price: '400000.00',
        direction: { connect: { code: 'QAITADAN' } },
        responsibleEmployee: { connect: { id: responsible.packageEmployeeId } },
        validFrom: new Date('2026-03-01'),
        validTo: new Date('2026-09-30'),
        items: {
          create: [
            {
              source: PackageItemSource.CATALOG,
              service: { connect: { id: service.id } },
              name: 'SMM-ведение (в пакете)',
              workScope: '10 Reels в месяц',
              workUnit: { connect: { code: 'REELS' } },
              volume: '10',
              unitPrice: '160000.00',
              sortOrder: 0,
            },
            {
              source: PackageItemSource.MANUAL,
              name: 'Настройка кабинета',
              workScope: 'разово',
              unitPrice: '50000.00',
              sortOrder: 1,
            },
          ],
        },
      },
    }));

  return { service, pkg };
}

/** Проект со снимками цен: изменение прайса и ставки не должно его менять. */
async function ensureSnapshotProject(
  prisma: PrismaClient,
  refs: {
    createdById: string;
    serviceId: string;
    packageId: string;
    employeeId: string;
  },
) {
  const existing = await prisma.project.findUnique({
    where: { code: 'DEMO-SNAPSHOT' },
  });
  if (existing) return existing;

  const client =
    (await prisma.client.findFirst({
      where: { name: 'Demo Client Qaitadan' },
    })) ??
    (await prisma.client.create({
      data: {
        name: 'Demo Client Qaitadan',
        type: 'LEGAL_ENTITY',
        createdById: refs.createdById,
      },
    }));

  return prisma.project.create({
    data: {
      code: 'DEMO-SNAPSHOT',
      name: 'Демо-проект (снимки цен)',
      clientId: client.id,
      createdById: refs.createdById,
      projectServices: {
        create: {
          serviceId: refs.serviceId,
          nameSnapshot: 'SMM-ведение',
          unitPrice: '150000.00',
          totalPrice: '150000.00',
        },
      },
      projectPackages: {
        create: {
          packageId: refs.packageId,
          nameSnapshot: 'Старт SMM',
          price: '400000.00',
          totalPrice: '400000.00',
        },
      },
      assignments: {
        create: {
          employeeId: refs.employeeId,
          roleLabel: 'SMM',
          rateSnapshot: '250000.00',
          rateUnitSnapshot: 'месяц',
        },
      },
    },
  });
}

export interface DemoSeedResult {
  readonly users: readonly string[];
  readonly service: string | null;
  readonly package: string | null;
  readonly project: string | null;
}

export async function seedDemoData(
  prisma: PrismaClient,
  env: SeedEnv,
): Promise<DemoSeedResult> {
  assertDemoSeedAllowed(env);
  const credentials = readDemoCredentials(env);
  await assertDemoDatabase(prisma, credentials.adminEmail, env);

  const admin = await ensureUser(prisma, {
    email: credentials.adminEmail,
    fullName: credentials.adminFullName,
    role: Role.ADMIN,
    password: credentials.adminPassword,
  });
  const demoUser = (
    name: string,
    fullName: string,
    role: Role,
    directions?: readonly string[],
  ) =>
    ensureUser(prisma, {
      email: `${name}${DEMO_EMAIL_DOMAIN}`,
      fullName,
      role,
      directions,
      password: credentials.demoPassword,
    });
  const ops = await demoUser('ops', 'Дана Ермекова', Role.OPERATIONS_DIRECTOR);
  const sales = await demoUser('sales', 'Нурлан Садыков', Role.SALES_HEAD, [
    'QAITADAN',
    'ADWAVE',
  ]);
  const teamLead = await demoUser('lead', 'Мадина Ахметова', Role.TEAM_LEAD, [
    'ADWAVE',
  ]);

  const smm = await ensureEmployee(prisma, {
    fullName: 'Айгуль Нурланова',
    category: EmployeeCategory.STAFF,
    position: 'SMM-специалист',
    email: 'aigul@example.com',
    phone: '+7 700 000 00 01',
    managerUserId: teamLead.id,
    specializations: ['SMM', 'Контент'],
    directions: ['QAITADAN', 'ADWAVE'],
    paymentTerm: { scheme: PaymentScheme.FIXED, fixedAmount: '250000.00' },
  });
  const designer = await ensureEmployee(prisma, {
    fullName: 'Ерлан Беков',
    category: EmployeeCategory.FREELANCER,
    position: 'Дизайнер',
    email: 'yerlan@example.com',
    phone: '+7 700 000 00 02',
    managerUserId: null,
    specializations: ['Дизайнер'],
    directions: ['ADWAVE'],
    paymentTerm: {
      scheme: PaymentScheme.PER_PROJECT,
      perProjectAmount: '180000.00',
    },
  });

  const { service, pkg } = await ensureCatalog(prisma, {
    serviceEmployeeId: smm.id,
    packageEmployeeId: designer.id,
  });
  const project = await ensureSnapshotProject(prisma, {
    createdById: admin.id,
    serviceId: service.id,
    packageId: pkg.id,
    employeeId: smm.id,
  });

  return {
    users: [admin.email, ops.email, sales.email, teamLead.email],
    service: service.code,
    package: pkg.code,
    project: project.code,
  };
}
