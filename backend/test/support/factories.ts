import { hashSync } from 'bcrypt';
import {
  EmployeeCategory,
  PackageItemSource,
  PaymentScheme,
  Prisma,
  type PrismaClient,
  Role,
  ServiceType,
} from '@prisma/client';
import { assign } from './access';

/**
 * Фабрики тестовых данных (§11.11): каждый тест создаёт то, что ему нужно, а не опирается
 * на общий seed. Значения по умолчанию валидны; тест переопределяет только важное для него.
 */
let sequence = 0;
const next = (): number => (sequence += 1);

export const TEST_PASSWORD = 'Test-password-1';
/** Стоимость bcrypt 4 — только для тестов: проверка пароля работает с любой стоимостью. */
const TEST_PASSWORD_HASH = hashSync(TEST_PASSWORD, 4);

type Db = PrismaClient | Prisma.TransactionClient;

type UserOverrides = Partial<Omit<Prisma.UserUncheckedCreateInput, 'roles'>> & {
  readonly roles?: readonly Role[];
  /** Направления ролей, которым они нужны; по умолчанию все. */
  readonly directionIds?: readonly string[];
};

async function allDirectionIds(db: Db): Promise<string[]> {
  const directions = await db.direction.findMany({ select: { id: true } });
  return directions.map(({ id }) => id);
}

export async function createUser(
  db: Db,
  { roles = [Role.PERFORMER], directionIds, ...overrides }: UserOverrides = {},
) {
  const n = next();
  const directions = directionIds ?? (await allDirectionIds(db));
  return db.user.create({
    data: {
      email: `user${n}@test.local`,
      fullName: `Test User ${n}`,
      passwordHash: TEST_PASSWORD_HASH,
      ...overrides,
      roles: {
        create: assign(roles, directions).map((assignment) => ({
          role: assignment.role,
          directions: {
            create: assignment.directionIds?.map((directionId) => ({
              directionId,
            })),
          },
        })),
      },
    },
  });
}

export function createEmployee(
  db: Db,
  overrides: Partial<Prisma.EmployeeUncheckedCreateInput> = {},
) {
  const n = next();
  return db.employee.create({
    data: {
      fullName: `Test Employee ${n}`,
      category: EmployeeCategory.STAFF,
      ...overrides,
    },
  });
}

/** Базовые условия: оклад 250 000 ₸ с начала 2026 года. */
export function createPaymentTerm(
  db: Db,
  employeeId: string,
  overrides: Partial<Prisma.PaymentTermUncheckedCreateInput> = {},
) {
  return db.paymentTerm.create({
    data: {
      employeeId,
      scheme: PaymentScheme.FIXED,
      fixedAmount: '250000.00',
      validFrom: new Date('2026-01-01'),
      ...overrides,
    },
  });
}

export function createService(
  db: Db,
  overrides: Partial<Prisma.ServiceUncheckedCreateInput> = {},
) {
  const n = next();
  return db.service.create({
    data: {
      name: `Test Service ${n}`,
      type: ServiceType.MONTHLY,
      unitPrice: new Prisma.Decimal('150000.00'),
      ...overrides,
    },
  });
}

/** Пакет из одной позиции каталога и одной ручной позиции. */
export async function createPackage(
  db: Db,
  overrides: Partial<Prisma.PackageUncheckedCreateInput> = {},
) {
  const n = next();
  const service = await createService(db);
  return db.package.create({
    data: {
      name: `Test Package ${n}`,
      price: new Prisma.Decimal('400000.00'),
      ...overrides,
      items: {
        create: [
          {
            source: PackageItemSource.CATALOG,
            serviceId: service.id,
            name: service.name,
            quantity: new Prisma.Decimal('1'),
            unitPrice: new Prisma.Decimal('160000.00'),
            sortOrder: 0,
          },
          {
            source: PackageItemSource.MANUAL,
            name: 'Настройка кабинета',
            quantity: new Prisma.Decimal('1'),
            unitPrice: new Prisma.Decimal('50000.00'),
            sortOrder: 1,
          },
        ],
      },
    },
    include: { items: { orderBy: { sortOrder: 'asc' } } },
  });
}

/**
 * Проект с зафиксированными ценами и ставкой: услуга, пакет и назначение сотрудника.
 * Снимки совпадают с текущими значениями справочников на момент создания.
 */
export async function createSnapshotProject(db: Db) {
  const n = next();
  const service = await createService(db);
  const pkg = await createPackage(db);
  const employee = await createEmployee(db);
  const paymentTerm = await createPaymentTerm(db, employee.id);
  const client = await db.client.create({ data: { name: `Test Client ${n}` } });
  const project = await db.project.create({
    data: {
      name: `Test Project ${n}`,
      clientId: client.id,
      projectServices: {
        create: {
          serviceId: service.id,
          nameSnapshot: service.name,
          unitPrice: service.unitPrice,
          totalPrice: service.unitPrice,
        },
      },
      projectPackages: {
        create: {
          packageId: pkg.id,
          nameSnapshot: pkg.name,
          price: pkg.price,
          totalPrice: pkg.price,
        },
      },
      assignments: {
        create: {
          employeeId: employee.id,
          roleLabel: 'SMM',
          rateSnapshot: paymentTerm.fixedAmount,
          rateUnitSnapshot: 'месяц',
        },
      },
    },
  });
  return { project, service, pkg, employee, paymentTerm };
}

export function createClient(
  db: Db,
  overrides: Partial<Prisma.ClientUncheckedCreateInput> = {},
) {
  return db.client.create({
    data: { name: `Test Client ${next()}`, ...overrides },
  });
}
export async function createDeal(
  db: Db,
  overrides: Partial<Prisma.DealUncheckedCreateInput> = {},
) {
  const clientId = overrides.clientId ?? (await createClient(db)).id;
  const responsibleUserId =
    overrides.responsibleUserId ??
    (await createUser(db, { roles: [Role.SALES_HEAD] })).id;
  return db.deal.create({
    data: {
      title: `Test Deal ${next()}`,
      clientId,
      responsibleUserId,
      ...overrides,
    },
  });
}
export async function createProposal(
  db: Db,
  overrides: Partial<Prisma.ProposalUncheckedCreateInput> = {},
) {
  const dealId = overrides.dealId ?? (await createDeal(db)).id;
  return db.proposal.create({
    data: {
      dealId,
      versionNo: 1,
      kind: 'FINAL',
      totalAmount: '100',
      ...overrides,
      items: {
        create: {
          lineNo: 1,
          source: 'MANUAL',
          name: 'Снимок услуги',
          billingType: 'MONTHLY',
          quantity: '1',
          unitPrice: '100',
          totalPrice: '100',
        },
      },
    },
    include: { items: true },
  });
}
