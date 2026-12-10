import {
  PackageItemSource,
  type PrismaClient,
  ServiceType,
} from '@prisma/client';

/**
 * Демо-каталог: услуги и пакеты обоих направлений. Данные вымышленные.
 * Как и весь seed, только создаёт недостающее и не меняет существующее (demo-data.ts).
 */

const byId = (id: string) => ({ connect: { id } });
const byCode = (code: string) => ({ connect: { code } });

/** Общая услуга: без направления, видна в обоих. */
async function ensureSmmService(prisma: PrismaClient, responsibleId: string) {
  return (
    (await prisma.service.findUnique({ where: { code: 'SMM_MONTHLY' } })) ??
    prisma.service.create({
      data: {
        code: 'SMM_MONTHLY',
        name: 'SMM-ведение',
        description: 'Ведение соцсетей',
        type: ServiceType.MONTHLY,
        billingUnit: 'месяц',
        workScope: '8 Reels в месяц',
        workUnit: byCode('REELS'),
        baseVolume: '8',
        unitPrice: '150000.00',
        responsibleEmployee: byId(responsibleId),
        validFrom: new Date('2026-01-01'),
        validTo: new Date('2026-12-31'),
      },
    })
  );
}

async function ensureStartPackage(
  prisma: PrismaClient,
  refs: { serviceId: string; responsibleId: string },
) {
  return (
    (await prisma.package.findUnique({ where: { code: 'START_SMM' } })) ??
    prisma.package.create({
      data: {
        code: 'START_SMM',
        name: 'Старт SMM',
        description: 'Демо-пакет',
        price: '400000.00',
        direction: byCode('QAITADAN'),
        responsibleEmployee: byId(refs.responsibleId),
        validFrom: new Date('2026-03-01'),
        validTo: new Date('2026-09-30'),
        items: {
          create: [
            {
              source: PackageItemSource.CATALOG,
              service: byId(refs.serviceId),
              name: 'SMM-ведение (в пакете)',
              workScope: '10 Reels в месяц',
              workUnit: byCode('REELS'),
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
    })
  );
}

/** Общая услуга и пакет Qaitadan; на них ссылается демо-проект. */
export async function ensureCatalog(
  prisma: PrismaClient,
  responsible: { serviceEmployeeId: string; packageEmployeeId: string },
) {
  const service = await ensureSmmService(prisma, responsible.serviceEmployeeId);
  const pkg = await ensureStartPackage(prisma, {
    serviceId: service.id,
    responsibleId: responsible.packageEmployeeId,
  });
  return { service, pkg };
}

async function ensureTargetService(
  prisma: PrismaClient,
  responsibleId: string,
) {
  return (
    (await prisma.service.findUnique({ where: { code: 'ADWAVE_TARGET' } })) ??
    prisma.service.create({
      data: {
        code: 'ADWAVE_TARGET',
        name: 'Таргетированная реклама',
        description: 'Запуск и ведение рекламных кампаний',
        type: ServiceType.MONTHLY,
        billingUnit: 'месяц',
        workScope: '2 рекламные кампании в месяц',
        workUnit: byCode('AD_CAMPAIGN'),
        baseVolume: '2',
        unitPrice: '220000.00',
        direction: byCode('ADWAVE'),
        responsibleEmployee: byId(responsibleId),
        validFrom: new Date('2026-01-01'),
        validTo: new Date('2026-12-31'),
      },
    })
  );
}

async function ensureAdwavePackage(
  prisma: PrismaClient,
  refs: { serviceId: string; responsibleId: string },
) {
  return (
    (await prisma.package.findUnique({ where: { code: 'ADWAVE_START' } })) ??
    prisma.package.create({
      data: {
        code: 'ADWAVE_START',
        name: 'Старт Adwave',
        description: 'Демо-пакет Adwave',
        price: '520000.00',
        direction: byCode('ADWAVE'),
        responsibleEmployee: byId(refs.responsibleId),
        validFrom: new Date('2026-02-01'),
        validTo: new Date('2026-12-31'),
        items: {
          create: [
            {
              source: PackageItemSource.CATALOG,
              service: byId(refs.serviceId),
              name: 'Таргетированная реклама (в пакете)',
              workScope: '3 рекламные кампании в месяц',
              workUnit: byCode('AD_CAMPAIGN'),
              volume: '3',
              unitPrice: '200000.00',
              sortOrder: 0,
            },
            {
              source: PackageItemSource.MANUAL,
              name: 'Аудит рекламного кабинета',
              workScope: 'разово',
              unitPrice: '120000.00',
              sortOrder: 1,
            },
          ],
        },
      },
    })
  );
}

/** Услуга и пакет Adwave: с ними выбор направления видно на обоих направлениях. */
export async function ensureAdwaveCatalog(
  prisma: PrismaClient,
  responsibleEmployeeId: string,
) {
  const service = await ensureTargetService(prisma, responsibleEmployeeId);
  const pkg = await ensureAdwavePackage(prisma, {
    serviceId: service.id,
    responsibleId: responsibleEmployeeId,
  });
  return { service, pkg };
}
