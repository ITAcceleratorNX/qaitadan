import {
  EmployeeCategory,
  PackageItemSource,
  type PrismaClient,
  Role,
  ServiceType,
  type User,
} from '@prisma/client';
import { hashPassword } from '../src/platform/security/password';

/**
 * Демо-данные для локальной разработки и CI (ADR-10, SEC-9).
 *
 * Обязательные для системы справочники создают миграции, а не seed.
 * Все функции только СОЗДАЮТ недостающее и никогда не обновляют существующее:
 * повторный запуск не сбрасывает пароли и не затирает правки разработчика.
 */

type SeedEnv = Readonly<Record<string, string | undefined>>;

const ALLOWED_ENVIRONMENTS = new Set(['development', 'test']);
const DEMO_EMAIL_DOMAIN = '@qaitadan.local';

interface DemoCredentials {
  readonly adminEmail: string;
  readonly adminFullName: string;
  readonly adminPassword: string;
  readonly demoPassword: string;
}

/** NODE_ENV должен быть задан явно: незаданное значение на сервере не открывает seed. */
export function assertDemoSeedAllowed(env: SeedEnv): void {
  if (!env.NODE_ENV || !ALLOWED_ENVIRONMENTS.has(env.NODE_ENV)) {
    throw new Error(
      `Demo seed is allowed only with NODE_ENV=development or test (got "${env.NODE_ENV ?? 'unset'}"). ` +
        'Create the first production accounts with the create-user CLI command.',
    );
  }
}

export function readDemoCredentials(env: SeedEnv): DemoCredentials {
  const { ADMIN_PASSWORD, DEMO_PASSWORD } = env;
  if (!ADMIN_PASSWORD || !DEMO_PASSWORD) {
    throw new Error(
      'Set ADMIN_PASSWORD and DEMO_PASSWORD in backend/.env (see .env.example)',
    );
  }
  return {
    adminEmail: (env.ADMIN_EMAIL ?? `admin${DEMO_EMAIL_DOMAIN}`).toLowerCase(),
    adminFullName: env.ADMIN_FULL_NAME ?? 'System Administrator',
    adminPassword: ADMIN_PASSWORD,
    demoPassword: DEMO_PASSWORD,
  };
}

/**
 * Защита от частой ошибки: локальный .env с NODE_ENV=development, а DATABASE_URL указывает
 * на рабочую базу. Если в базе есть пользователи не из демо-набора, seed отказывается работать.
 */
export async function assertDemoDatabase(
  prisma: PrismaClient,
  adminEmail: string,
  env: SeedEnv,
): Promise<void> {
  if (env.SEED_FORCE === 'true') return;
  const foreignUsers = await prisma.user.count({
    where: {
      NOT: [{ email: { endsWith: DEMO_EMAIL_DOMAIN } }, { email: adminEmail }],
    },
  });
  if (foreignUsers > 0) {
    throw new Error(
      `The database has ${foreignUsers} non-demo user(s): it looks like a real database. ` +
        'Check DATABASE_URL. For a local database with your own users, run with SEED_FORCE=true.',
    );
  }
}

async function ensureUser(
  prisma: PrismaClient,
  user: { email: string; fullName: string; role: Role; password: string },
): Promise<User> {
  const { password, role, ...data } = user;
  const existing = await prisma.user.findUnique({
    where: { email: data.email },
  });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      ...data,
      passwordHash: await hashPassword(password),
      roles: { create: { role } },
    },
  });
}

async function ensureEmployee(
  prisma: PrismaClient,
  employee: {
    fullName: string;
    category: EmployeeCategory;
    position: string;
    baseRate: string;
    rateUnit: string;
    email: string;
    phone: string;
    managerUserId: string | null;
    specializations: readonly string[];
  },
) {
  const existing = await prisma.employee.findFirst({
    where: { fullName: employee.fullName },
  });
  if (existing) return existing;
  const { specializations, ...data } = employee;
  return prisma.employee.create({
    data: {
      ...data,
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
        unitPrice: '150000.00',
        responsibleEmployeeId: responsible.serviceEmployeeId,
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
        responsibleEmployeeId: responsible.packageEmployeeId,
        validFrom: new Date('2026-03-01'),
        validTo: new Date('2026-09-30'),
        items: {
          create: [
            {
              source: PackageItemSource.CATALOG,
              serviceId: service.id,
              name: 'SMM-ведение (в пакете)',
              workScope: '10 Reels в месяц',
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
      data: { name: 'Demo Client Qaitadan', createdById: refs.createdById },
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
  const ops = await ensureUser(prisma, {
    email: `ops${DEMO_EMAIL_DOMAIN}`,
    fullName: 'Дана Ермекова',
    role: Role.OPERATIONS_DIRECTOR,
    password: credentials.demoPassword,
  });
  const sales = await ensureUser(prisma, {
    email: `sales${DEMO_EMAIL_DOMAIN}`,
    fullName: 'Нурлан Садыков',
    role: Role.SALES_HEAD,
    password: credentials.demoPassword,
  });
  const teamLead = await ensureUser(prisma, {
    email: `lead${DEMO_EMAIL_DOMAIN}`,
    fullName: 'Мадина Ахметова',
    role: Role.TEAM_LEAD,
    password: credentials.demoPassword,
  });

  const smm = await ensureEmployee(prisma, {
    fullName: 'Айгуль Нурланова',
    category: EmployeeCategory.STAFF,
    position: 'SMM-специалист',
    baseRate: '250000.00',
    rateUnit: 'месяц',
    email: 'aigul@example.com',
    phone: '+7 700 000 00 01',
    managerUserId: teamLead.id,
    specializations: ['SMM', 'Контент'],
  });
  const designer = await ensureEmployee(prisma, {
    fullName: 'Ерлан Беков',
    category: EmployeeCategory.FREELANCER,
    position: 'Дизайнер',
    baseRate: '180000.00',
    rateUnit: 'проект',
    email: 'yerlan@example.com',
    phone: '+7 700 000 00 02',
    managerUserId: null,
    specializations: ['Контент'],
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
