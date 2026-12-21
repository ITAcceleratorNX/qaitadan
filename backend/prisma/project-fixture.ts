import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
type Db = PrismaClient | Prisma.TransactionClient;
interface Refs {
  readonly name: string;
  readonly code?: string;
  readonly createdById: string;
  readonly serviceId: string;
  readonly packageId: string;
  readonly employeeId: string;
  /** Направление проекта; по умолчанию Qaitadan */
  readonly directionCode?: string;
  /** Роль единственного участника; по умолчанию SMM */
  readonly projectRoleCode?: string;
}
/** Только синтетические данные seed/фабрик, без общих записей и без зависимости тестов от seed. */
export async function createProjectFixture(db: Db, refs: Refs) {
  // Только id: фикстура работает и на базе до поздних миграций (migrations.int-spec)
  const direction = await db.direction.findUniqueOrThrow({
    where: { code: refs.directionCode ?? 'QAITADAN' },
    select: { id: true },
  });
  const client = await db.client.create({
    data: { name: `${refs.name}: клиент`, createdById: refs.createdById },
  });
  const deal = await db.deal.create({
    data: {
      title: refs.name,
      clientId: client.id,
      directionId: direction.id,
      responsibleUserId: refs.createdById,
      status: 'WON',
      stage: 'CONTRACT_SIGNED',
    },
  });
  const contract = await fixtureContract(db, deal, refs);
  const project = await fixtureProject(
    db,
    refs,
    deal,
    contract.id,
    direction.id,
  );
  const period = await db.projectPeriod.create({
    data: {
      projectId: project.id,
      dealId: deal.id,
      seqNo: 1,
      startsOn: new Date('2026-12-01'),
      endsOn: new Date('2026-12-31'),
      prolongationDueOn: new Date('2026-12-26'),
      contractVersionId: contract.currentVersionId,
      status: 'ACTIVE',
    },
  });
  if (!contract.currentVersionId)
    throw new Error('Fixture contract has no version');
  await fixtureScope(db, project, period.id, contract.currentVersionId, refs);
  return project;
}
async function fixtureContract(
  db: Db,
  deal: { id: string; clientId: string },
  refs: Refs,
) {
  const [service, pkg] = await Promise.all([
    db.service.findUniqueOrThrow({ where: { id: refs.serviceId } }),
    db.package.findUniqueOrThrow({ where: { id: refs.packageId } }),
  ]);
  const contract = await db.contract.create({
    data: {
      dealId: deal.id,
      clientId: deal.clientId,
      number: `FIXTURE-${randomUUID()}`,
    },
  });
  const version = await fixtureVersion(db, contract.id, deal.id, service, pkg);
  await db.contractVersion.update({
    where: { id: version.id },
    data: { status: 'ON_APPROVAL', lockedAt: new Date('2026-12-01T00:00:00Z') },
  });
  await db.contractVersion.update({
    where: { id: version.id },
    data: { status: 'APPROVED', approvedAt: new Date('2026-12-01T00:00:00Z') },
  });
  return db.contract.update({
    where: { id: contract.id },
    data: {
      status: 'SIGNED',
      currentVersionId: version.id,
      signedOn: new Date('2026-12-01'),
      signedById: refs.createdById,
      signedDocumentUrl: 'https://files.test/fixture.pdf',
    },
  });
}

async function fixtureScope(
  db: Db,
  project: { id: string },
  periodId: string,
  versionId: string,
  { employeeId, projectRoleCode = 'SMM' }: Refs,
) {
  const items = await db.contractItem.findMany({
    where: { contractVersionId: versionId },
  });
  await db.projectScopeItem.createMany({
    data: items.map((i) => ({
      projectId: project.id,
      projectPeriodId: periodId,
      contractVersionId: versionId,
      contractItemId: i.id,
      serviceId: i.serviceId,
      packageId: i.packageId,
      nameSnapshot: i.name,
      billingType: i.billingType,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      totalPrice: i.totalPrice,
    })),
  });
  const role = await db.projectRole.findUniqueOrThrow({
    where: { code: projectRoleCode },
  });
  // SQL, а не create(): клиент Prisma пишет поздние колонки со значением по умолчанию
  // (share_percent), которых ещё нет на базе до миграции (migrations.int-spec)
  await db.$executeRaw`
    INSERT INTO project_assignments
      (id, project_id, employee_id, project_role_id, stage, valid_from, updated_at)
    VALUES (gen_random_uuid(), ${project.id}::uuid, ${employeeId}::uuid,
      ${role.id}::uuid, 'CONFIRMED', '2026-12-01', now())`;
}

async function fixtureVersion(
  db: Db,
  contractId: string,
  dealId: string,
  service: Prisma.ServiceGetPayload<object>,
  pkg: Prisma.PackageGetPayload<object>,
) {
  return db.contractVersion.create({
    data: {
      contractId,
      dealId,
      versionNo: 1,
      amount: new Prisma.Decimal(requiredPrice(service.unitPrice)).add(
        requiredPrice(pkg.price),
      ),
      periodLength: 1,
      periodUnit: 'MONTH',
      items: {
        create: [
          {
            source: 'SERVICE',
            serviceId: service.id,
            lineNo: 1,
            name: service.name,
            billingType: 'MONTHLY',
            quantity: '1',
            unitPrice: requiredPrice(service.unitPrice),
            totalPrice: requiredPrice(service.unitPrice),
          },
          {
            source: 'PACKAGE',
            packageId: pkg.id,
            lineNo: 2,
            name: pkg.name,
            billingType: 'MONTHLY',
            quantity: '1',
            unitPrice: requiredPrice(pkg.price),
            totalPrice: requiredPrice(pkg.price),
          },
        ],
      },
    },
  });
}

function fixtureProject(
  db: Db,
  refs: Refs,
  deal: { id: string; clientId: string },
  contractId: string,
  directionId: string,
) {
  return db.project.create({
    data: {
      name: refs.name,
      code: refs.code,
      clientId: deal.clientId,
      dealId: deal.id,
      directionId,
      contractId,
      createdById: refs.createdById,
      startDate: new Date('2026-12-01'),
      endDate: new Date('2026-12-31'),
    },
  });
}

function requiredPrice<T>(price: T | null): T {
  if (price === null) throw new Error('Demo fixture requires a price');
  return price;
}
