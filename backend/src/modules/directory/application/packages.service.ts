import {
  CatalogPrices,
  currentPriceSelect,
  currentAmount,
} from './catalog-prices';
import { Clock } from '../../../platform/time/clock';
import { toBusinessDate } from '../../../platform/time/business-date';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { pageWindow, toPage } from '../../../platform/http/page';
import {
  type DatabaseClient,
  assertSelectable,
  claimVersion,
} from '../../../platform/records';
import { assertWorkQuantities } from './work-quantities';
import type { EnumCode } from '../domain/enum-labels';
import { itemsTotal } from '../domain/package-total';
import {
  CATALOG_ORDER,
  CATALOG_SELECT,
  type CatalogFields,
  type CatalogFilter,
  REFERENCE_SELECT,
  assertCatalogLinks,
  catalogWhere,
  toCatalogAudit,
  toCatalogData,
  toPeriodView,
} from './catalog';

/** Название и цена позиции свои: изменение услуги их не меняет. */
export interface PackageItemFields {
  readonly source: EnumCode<'packageItemSource'>;
  /** Только у позиции из каталога. */
  readonly serviceId?: string | null;
  readonly name: string;
  readonly workScope?: string | null;
  readonly quantity?: string;
  readonly unitPrice: string;
  readonly workUnitId?: string | null;
  /** Плановый объём в единицах workUnitId, число строкой. */
  readonly volume?: string | null;
}

export interface PackageFields extends CatalogFields {
  /** Цена пакета не обязана совпадать с суммой позиций. */
  readonly price?: string | null;
  readonly priceValidFrom?: string;
  /** Весь состав в нужном порядке: прежний заменяется целиком. */
  readonly items: readonly PackageItemFields[];
}

const SELECT = {
  ...CATALOG_SELECT,
  price: true,
  items: {
    select: {
      source: true,
      serviceId: true,
      service: {
        select: { isActive: true, directionId: true, workUnitId: true },
      },
      name: true,
      workScope: true,
      quantity: true,
      unitPrice: true,
      workUnit: REFERENCE_SELECT,
      volume: true,
    },
    orderBy: { sortOrder: 'asc' },
  },
} as const;

const selection = (clock: Clock) => ({
  ...SELECT,
  ...currentPriceSelect(clock),
});

const findPackage = (
  db: DatabaseClient,
  id: string,
  select: ReturnType<typeof selection>,
) => db.package.findUnique({ where: { id }, select });

type PackageRecord = NonNullable<Awaited<ReturnType<typeof findPackage>>>;

/**
 * Пакеты услуг. Пакет и его позиции — одно целое: сохраняются вместе, под одной version
 * и одной записью в журнале. Поэтому отдельных действий с позициями нет.
 */
@Injectable()
export class PackagesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly prices: CatalogPrices,
    private readonly clock: Clock,
  ) {}

  /** В списке только число позиций и их сумма, сам состав — в карточке. */
  private get select() {
    return selection(this.clock);
  }

  async findAll(filter: CatalogFilter) {
    const where = {
      ...catalogWhere(filter),
      ...(filter.status === undefined || filter.status === 'active'
        ? { items: { none: { service: { isActive: false } } } }
        : {}),
    };
    const tables = this.txHost.tx;
    const [items, total] = await Promise.all([
      tables.package.findMany({
        where,
        select: this.select,
        orderBy: [...CATALOG_ORDER],
        ...pageWindow(filter),
      }),
      tables.package.count({ where }),
    ]);
    return toPage(items.map(toSummary), total, filter);
  }

  async findOne(id: string) {
    return toView(await this.load(id));
  }

  create({ items, priceValidFrom, ...fields }: PackageFields) {
    return this.txHost.withTransaction(async () => {
      items = await this.prepareItems(items);
      await this.assertLinks({ ...fields, items });
      const created = toView(
        await this.txHost.tx.package.create({
          data: {
            ...toCatalogData(fields),
            items: { create: items.map(toItemData) },
          },
          select: this.select,
        }),
      );
      await this.prices.create(
        { packageId: created.id },
        fields.price ?? null,
        priceValidFrom ?? toBusinessDate(this.clock.now()),
      );
      await this.recordChange(null, created);
      return this.findOne(created.id);
    });
  }

  update(
    id: string,
    { version, ...fields }: Partial<PackageFields> & { version: number },
  ) {
    return this.change(id, fields, version);
  }

  setActive(id: string, isActive: boolean) {
    return this.change(id, { isActive });
  }

  private change(
    id: string,
    {
      items,
      priceValidFrom,
      ...fields
    }: Partial<PackageFields> & {
      isActive?: boolean;
    },
    version?: number,
  ) {
    return this.txHost.withTransaction(async () => {
      await claimVersion(this.txHost.tx.package, id, version);
      const before = await this.load(id);
      if (items) items = await this.prepareItems(items);
      await this.assertLinks({ ...fields, items }, before);
      const after = toView(
        await this.txHost.tx.package.update({
          where: { id },
          data: {
            ...toCatalogData(fields),
            items: items && { deleteMany: {}, create: items.map(toItemData) },
          },
          select: this.select,
        }),
      );
      if (fields.price !== undefined) {
        await this.prices.change(
          { packageId: id },
          fields.price,
          priceValidFrom ?? toBusinessDate(this.clock.now()),
        );
      }
      await this.recordChange(toView(before), after);
      return this.findOne(id);
    });
  }

  private async load(id: string): Promise<PackageRecord> {
    const found = await findPackage(this.txHost.tx, id, this.select);
    if (!found) throw new DomainError('NOT_FOUND');
    return found;
  }

  /** Услуги всех позиций проверяет один запрос, а не по одному на позицию (ARCH-8). */
  private async assertLinks(
    fields: Partial<PackageFields>,
    before?: PackageRecord,
  ): Promise<void> {
    const db = this.txHost.tx;
    const items =
      fields.items ??
      before?.items.map(({ workUnit, ...item }) => ({
        ...item,
        workUnitId: workUnit?.id,
      })) ??
      [];
    const catalog = items.filter((i) => i.source === 'CATALOG');
    if (!catalog.length) throw new DomainError('PACKAGE_CATALOG_ITEM_REQUIRED');
    const ids = catalog.map((i) => i.serviceId);
    if (new Set(ids).size !== ids.length)
      throw new DomainError('PACKAGE_SERVICE_DUPLICATE');
    const services = await db.service.findMany({
      where: { id: { in: ids.filter((id): id is string => !!id) } },
      select: { id: true, directionId: true },
    });
    const directionId =
      fields.directionId === undefined
        ? before?.direction?.id
        : fields.directionId;
    if (
      services.some(
        (s) => s.directionId !== null && s.directionId !== directionId,
      )
    )
      throw new DomainError('CATALOG_DIRECTION_MISMATCH');
    await assertCatalogLinks(db, fields, before);
    await assertSelectable(
      db.service,
      'SERVICE_NOT_AVAILABLE',
      items.map(({ serviceId }) => serviceId),
      before?.items.map(({ serviceId }) => serviceId),
    );
    await assertSelectable(
      db.workUnit,
      'WORK_UNIT_NOT_AVAILABLE',
      items.map(({ workUnitId }) => workUnitId),
      before?.items.map(({ workUnit }) => workUnit?.id),
    );
    await assertWorkQuantities(
      db,
      items,
      before?.items.map(({ workUnit, volume }) => ({
        workUnitId: workUnit?.id,
        volume,
      })),
    );
  }

  private async prepareItems(
    items: readonly PackageItemFields[],
  ): Promise<readonly PackageItemFields[]> {
    const services = await this.txHost.tx.service.findMany({
      where: {
        id: {
          in: items.flatMap((i) =>
            i.source === 'CATALOG' && i.serviceId ? [i.serviceId] : [],
          ),
        },
      },
      select: { id: true, workUnitId: true },
    });
    return items.map((item) => {
      if (item.source !== 'CATALOG') return item;
      if (!item.serviceId)
        throw new DomainError('PACKAGE_ITEM_SERVICE_INVALID');
      const service = services.find((s) => s.id === item.serviceId);
      if (!service) throw new DomainError('SERVICE_NOT_AVAILABLE');
      return {
        ...item,
        workUnitId: service.workUnitId,
        volume: service.workUnitId
          ? (item.volume ?? item.quantity ?? '1')
          : null,
      };
    });
  }

  private recordChange(before: PackageView | null, after: PackageView) {
    return this.audit.recordChange({
      entityType: 'Package',
      entityId: after.id,
      before: before && packageAudit(before),
      after: packageAudit(after),
    });
  }
}

const toItemData = (item: PackageItemFields, sortOrder: number) => ({
  ...item,
  sortOrder,
});

function toSummary({ items, prices, _count, ...fields }: PackageRecord) {
  const total = itemsTotal(
    items.map(({ quantity, unitPrice }) => ({
      quantity: quantity.toString(),
      unitPrice: unitPrice.toString(),
    })),
  );
  return {
    ...fields,
    ...toPeriodView(fields),
    price: currentAmount({ prices, _count }, fields.price),
    isSelectable:
      fields.isActive &&
      items.some((i) => i.source === 'CATALOG') &&
      items.every((i) => !i.service || i.service.isActive),
    itemsCount: items.length,
    estimatedItemsTotal: total.toString(),
  };
}

function toView(record: PackageRecord) {
  return {
    ...toSummary(record),
    items: record.items.map((item) => ({
      source: item.source,
      serviceId: item.serviceId,
      name: item.name,
      workScope: item.workScope,
      workUnit: item.workUnit,
      quantity: item.quantity.toString(),
      unitPrice: item.unitPrice.toFixed(2),
      volume: item.volume?.toString() ?? null,
    })),
  };
}

type PackageView = ReturnType<typeof toView>;

function packageAudit(value: PackageView) {
  const result = toCatalogAudit(value);
  delete (result as Partial<typeof result>).isSelectable;
  return result;
}
