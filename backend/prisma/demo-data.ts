import { createProjectFixture } from './project-fixture';
import {
  EmployeeCategory,
  PaymentScheme,
  type PrismaClient,
  type User,
} from '@prisma/client';
import { ensureAdwaveCatalog, ensureCatalog } from './demo-catalog';
import { ensureDemoCatalogExtras } from './demo-catalog-extras';
import { ensureDemoRole } from './demo-role';
import { ensureDemoCalendar } from './demo-calendar';
import { ensureDemoEconomics } from './demo-economics';
import { ensureDemoNorms } from './demo-norms';
import { ensureDemoSales } from './demo-sales';
import { DEMO_SMM_TASKS, ensureDemoTasks } from './demo-tasks';
import { DEMO_ACCOUNTS, DEMO_TEAM, type DemoTeamMember } from './demo-team';
import { resolvePayRules } from '../src/modules/directory/domain/pay-rules';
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
    /** Код роли. */
    role: string;
    /** Коды направлений, если они нужны этой роли. */
    directions?: readonly string[];
    password: string;
    /** false — учётная запись отключена. */
    isActive?: boolean;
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
          role: { connect: { code: role } },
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
    paymentTerm?: DemoTeamMember['paymentTerm'];
    userId?: string;
    isActive?: boolean;
    isOrganization?: boolean;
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
      ...(paymentTerm && {
        paymentTerms: {
          create: {
            ...resolvePayRules(paymentTerm.scheme, {}),
            ...paymentTerm,
            validFrom: new Date('2026-01-01'),
          },
        },
      }),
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

/** Остальная демо-команда (demo-team.ts): менеджеры и учётные записи — по именам из accounts. */
async function ensureDemoTeam(
  prisma: PrismaClient,
  accounts: ReadonlyMap<string, User>,
) {
  const idOf = (name: string) => {
    const user = accounts.get(name);
    if (!user) throw new Error(`Unknown demo account: ${name}`);
    return user.id;
  };
  for (const { manager, account, ...person } of DEMO_TEAM) {
    await ensureEmployee(prisma, {
      ...person,
      managerUserId: manager ? idOf(manager) : null,
      userId: account ? idOf(account) : undefined,
    });
  }
}

/**
 * Демо-проект: снимки цен (изменение прайса и ставки его не меняют) и один участник.
 * По проекту на направление, чтобы на приёмке было видно оба порядка работы (ТЗ проектов).
 */
async function ensureDemoProject(
  prisma: PrismaClient,
  refs: Parameters<typeof createProjectFixture>[1] & { code: string },
) {
  const existing = await prisma.project.findUnique({
    where: { code: refs.code },
  });
  if (existing) return existing;
  return prisma.$transaction((tx) => createProjectFixture(tx, refs));
}

export interface DemoSeedResult {
  readonly users: readonly string[];
  readonly service: string | null;
  readonly package: string | null;
  readonly project: string | null;
  readonly adwaveProject: string | null;
}

export async function seedDemoData(
  prisma: PrismaClient,
  env: SeedEnv,
): Promise<DemoSeedResult> {
  assertDemoSeedAllowed(env);
  const credentials = readDemoCredentials(env);
  await assertDemoDatabase(prisma, credentials.adminEmail, env);
  await ensureDemoRole(prisma);

  const admin = await ensureUser(prisma, {
    email: credentials.adminEmail,
    fullName: credentials.adminFullName,
    role: 'ADMIN',
    password: credentials.adminPassword,
  });
  const demoUser = (
    name: string,
    fullName: string,
    role: string,
    directions?: readonly string[],
  ) =>
    ensureUser(prisma, {
      email: `${name}${DEMO_EMAIL_DOMAIN}`,
      fullName,
      role,
      directions,
      password: credentials.demoPassword,
    });
  const ops = await demoUser('ops', 'Дана Ермекова', 'OPERATIONS_DIRECTOR');
  const sales = await demoUser('sales', 'Нурлан Садыков', 'SALES_HEAD', [
    'QAITADAN',
    'ADWAVE',
  ]);
  const teamLead = await demoUser('lead', 'Мадина Ахметова', 'TEAM_LEAD', [
    'ADWAVE',
  ]);
  const accounts = new Map([
    ['ops', ops],
    ['lead', teamLead],
  ]);
  for (const { name, ...account } of DEMO_ACCOUNTS) {
    const email = `${name}${DEMO_EMAIL_DOMAIN}`;
    const password = credentials.demoPassword;
    accounts.set(
      name,
      await ensureUser(prisma, { ...account, email, password }),
    );
  }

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
    directions: ['QAITADAN'],
    paymentTerm: {
      scheme: PaymentScheme.PER_PROJECT,
      perProjectAmount: '180000.00',
    },
  });

  const { service, pkg } = await ensureCatalog(prisma, {
    serviceEmployeeId: smm.id,
    packageEmployeeId: designer.id,
  });
  await ensureDemoTeam(prisma, accounts);
  const targetologist = await prisma.employee.findFirstOrThrow({
    where: { email: 'daniyar@example.com' },
  });
  const adwave = await ensureAdwaveCatalog(prisma, targetologist.id);
  await ensureDemoEconomics(prisma, admin.id);
  await ensureDemoCalendar(prisma, admin.id);
  await ensureDemoNorms(prisma, admin.id);
  await ensureDemoCatalogExtras(prisma, {
    qaitadan: smm.id,
    adwave: targetologist.id,
  });
  const project = await ensureDemoProject(prisma, {
    createdById: admin.id,
    serviceId: service.id,
    packageId: pkg.id,
    employeeId: smm.id,
    name: 'Демо-проект (снимки цен)',
    code: 'DEMO-SNAPSHOT',
  });
  const adwaveProject = await ensureDemoProject(prisma, {
    createdById: admin.id,
    serviceId: adwave.service.id,
    packageId: adwave.pkg.id,
    employeeId: targetologist.id,
    name: 'Демо-проект Adwave (таргет)',
    code: 'DEMO-ADWAVE',
    directionCode: 'ADWAVE',
    projectRoleCode: 'TARGETOLOGIST',
  });

  const editorAccount = accounts.get('editor');
  const editor = await prisma.employee.findFirst({
    where: { userId: editorAccount?.id },
  });
  if (editorAccount && editor)
    await ensureDemoTasks(prisma, {
      projectId: project.id,
      assignerUserId: ops.id,
      employeeId: editor.id,
      employeeUserId: editorAccount.id,
    });

  // Задачи SMM-специалиста ставит опер. директор: у неё есть учётная запись для показа
  const smmAccount = smm.userId ?? ops.id;
  await ensureDemoTasks(
    prisma,
    {
      projectId: project.id,
      assignerUserId: ops.id,
      employeeId: smm.id,
      employeeUserId: smmAccount,
    },
    DEMO_SMM_TASKS,
  );
  await ensureDemoSales(prisma, { salesId: sales.id, opsId: ops.id });

  return {
    users: [admin, sales, ...accounts.values()].map((user) => user.email),
    service: service.code,
    package: pkg.code,
    project: project.code,
    adwaveProject: adwaveProject.code,
  };
}
