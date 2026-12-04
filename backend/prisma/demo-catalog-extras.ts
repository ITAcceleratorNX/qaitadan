import {
  PackageItemSource,
  type PrismaClient,
  ServiceType,
} from '@prisma/client';

/**
 * Ещё услуги и пакеты для показа: разовые и ежемесячные, общая услуга, пакет из трёх
 * позиций и снятые с продажи — для колонки «Архив». Данные вымышленные.
 * Как и весь seed, только создаёт недостающее (demo-data.ts).
 */

/** Ответственный сотрудник: демо-сотрудник Qaitadan или Adwave. */
type Owner = 'qaitadan' | 'adwave';

interface DemoService {
  code: string;
  name: string;
  description: string;
  type: ServiceType;
  billingUnit: string;
  workScope: string;
  workUnit?: string;
  baseVolume?: string;
  unitPrice: string;
  /** Код направления; без него услуга общая. */
  direction?: string;
  owner: Owner;
  year: number;
  isActive?: boolean;
}

interface DemoPackageItem {
  /** Код услуги каталога; без него позиция введена вручную. */
  service?: string;
  name: string;
  workScope: string;
  workUnit?: string;
  volume?: string;
  unitPrice: string;
}

interface DemoPackage {
  code: string;
  name: string;
  description: string;
  price: string;
  direction: string;
  owner: Owner;
  year: number;
  isActive?: boolean;
  items: readonly DemoPackageItem[];
}

const SERVICES: readonly DemoService[] = [
  {
    code: 'QTD_REELS_SHOOT',
    name: 'Съёмка Reels',
    description: 'Съёмочный день с видеографом',
    type: ServiceType.ONE_TIME,
    billingUnit: 'съёмочный день',
    workScope: '1 съёмочный день',
    workUnit: 'SHOOTING_DAY',
    baseVolume: '1',
    unitPrice: '90000.00',
    direction: 'QAITADAN',
    owner: 'qaitadan',
    year: 2026,
  },
  {
    code: 'STRATEGY',
    name: 'Стратегия продвижения',
    description: 'Анализ, позиционирование и контент-план',
    type: ServiceType.ONE_TIME,
    billingUnit: 'проект',
    workScope: 'Документ стратегии',
    unitPrice: '300000.00',
    owner: 'qaitadan',
    year: 2026,
  },
  {
    code: 'ADWAVE_CONTEXT',
    name: 'Контекстная реклама',
    description: 'Поисковая реклама и ретаргетинг',
    type: ServiceType.MONTHLY,
    billingUnit: 'месяц',
    workScope: '2 рекламные кампании в месяц',
    workUnit: 'AD_CAMPAIGN',
    baseVolume: '2',
    unitPrice: '180000.00',
    direction: 'ADWAVE',
    owner: 'adwave',
    year: 2026,
  },
  {
    code: 'QTD_BLOG',
    name: 'Ведение блога',
    description: 'Снята с продажи',
    type: ServiceType.MONTHLY,
    billingUnit: 'месяц',
    workScope: '12 постов в месяц',
    workUnit: 'POST',
    baseVolume: '12',
    unitPrice: '120000.00',
    direction: 'QAITADAN',
    owner: 'qaitadan',
    year: 2025,
    isActive: false,
  },
];

const PACKAGES: readonly DemoPackage[] = [
  {
    code: 'QTD_COMPLEX',
    name: 'Комплекс Qaitadan',
    description: 'Стратегия, ведение и съёмки',
    price: '900000.00',
    direction: 'QAITADAN',
    owner: 'qaitadan',
    year: 2026,
    items: [
      {
        service: 'STRATEGY',
        name: 'Стратегия продвижения',
        workScope: 'Документ стратегии',
        unitPrice: '250000.00',
      },
      {
        service: 'SMM_MONTHLY',
        name: 'SMM-ведение',
        workScope: '12 Reels в месяц',
        workUnit: 'REELS',
        volume: '12',
        unitPrice: '200000.00',
      },
      {
        service: 'QTD_REELS_SHOOT',
        name: 'Съёмка Reels',
        workScope: '2 съёмочных дня',
        workUnit: 'SHOOTING_DAY',
        volume: '2',
        unitPrice: '80000.00',
      },
    ],
  },
  {
    code: 'ADWAVE_PERFORMANCE',
    name: 'Performance Adwave',
    description: 'Таргет и контекст под одну цель',
    price: '700000.00',
    direction: 'ADWAVE',
    owner: 'adwave',
    year: 2026,
    items: [
      {
        service: 'ADWAVE_TARGET',
        name: 'Таргетированная реклама',
        workScope: '2 рекламные кампании в месяц',
        workUnit: 'AD_CAMPAIGN',
        volume: '2',
        unitPrice: '200000.00',
      },
      {
        service: 'ADWAVE_CONTEXT',
        name: 'Контекстная реклама',
        workScope: '2 рекламные кампании в месяц',
        workUnit: 'AD_CAMPAIGN',
        volume: '2',
        unitPrice: '170000.00',
      },
    ],
  },
  {
    code: 'QTD_START_2025',
    name: 'Старт SMM 2025',
    description: 'Прошлогодний пакет',
    price: '350000.00',
    direction: 'QAITADAN',
    owner: 'qaitadan',
    year: 2025,
    isActive: false,
    items: [
      {
        name: 'SMM-ведение',
        workScope: '8 Reels в месяц',
        workUnit: 'REELS',
        volume: '8',
        unitPrice: '150000.00',
      },
    ],
  },
];

const byCode = (code: string) => ({ connect: { code } });
const yearOf = (year: number) => ({
  validFrom: new Date(`${String(year)}-01-01`),
  validTo: new Date(`${String(year)}-12-31`),
});

export async function ensureDemoCatalogExtras(
  prisma: PrismaClient,
  owners: Readonly<Record<Owner, string>>,
) {
  for (const { owner, year, workUnit, direction, ...data } of SERVICES) {
    if (await prisma.service.findUnique({ where: { code: data.code } }))
      continue;
    await prisma.service.create({
      data: {
        ...data,
        ...yearOf(year),
        responsibleEmployee: { connect: { id: owners[owner] } },
        workUnit: workUnit ? byCode(workUnit) : undefined,
        direction: direction ? byCode(direction) : undefined,
      },
    });
  }
  for (const { owner, year, items, direction, ...data } of PACKAGES) {
    if (await prisma.package.findUnique({ where: { code: data.code } }))
      continue;
    await prisma.package.create({
      data: {
        ...data,
        ...yearOf(year),
        direction: byCode(direction),
        responsibleEmployee: { connect: { id: owners[owner] } },
        items: {
          create: items.map(({ service, workUnit, ...item }, sortOrder) => ({
            ...item,
            sortOrder,
            source: service
              ? PackageItemSource.CATALOG
              : PackageItemSource.MANUAL,
            service: service ? byCode(service) : undefined,
            workUnit: workUnit ? byCode(workUnit) : undefined,
          })),
        },
      },
    });
  }
}
