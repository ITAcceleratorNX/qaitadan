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
  readonly price: string;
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

const findPackage = (db: DatabaseClient, id: string) =>
  db.package.findUnique({ where: { id }, select: SELECT });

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
  ) {}

  /** В списке только число позиций и их сумма, сам состав — в карточке. */
  async findAll(filter: CatalogFilter) {
    const where = catalogWhere(filter);
    const tables = this.txHost.tx;
    const [items, total] = await Promise.all([
      tables.package.findMany({
        where,
        select: SELECT,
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

  create({ items, ...fields }: PackageFields) {
    return this.txHost.withTransaction(async () => {
      await this.assertLinks({ ...fields, items });
      const created = toView(
        await this.txHost.tx.package.create({
          data: {
            ...toCatalogData(fields),
            items: { create: items.map(toItemData) },
          },
          select: SELECT,
        }),
      );
      await this.recordChange(null, created);
      return created;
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
      ...fields
    }: Partial<PackageFields> & {
      isActive?: boolean;
    },
    version?: number,
  ) {
    return this.txHost.withTransaction(async () => {
      await claimVersion(this.txHost.tx.package, id, version);
      const before = await this.load(id);
      await this.assertLinks({ ...fields, items }, before);
      const after = toView(
        await this.txHost.tx.package.update({
          where: { id },
          data: {
            ...toCatalogData(fields),
            items: items && { deleteMany: {}, create: items.map(toItemData) },
          },
          select: SELECT,
        }),
      );
      await this.recordChange(toView(before), after);
      return after;
    });
  }

  private async load(id: string): Promise<PackageRecord> {
    const found = await findPackage(this.txHost.tx, id);
    if (!found) throw new DomainError('NOT_FOUND');
    return found;
  }

  /** Услуги всех позиций проверяет один запрос, а не по одному на позицию (ARCH-8). */
  private async assertLinks(
    fields: Partial<PackageFields>,
    before?: PackageRecord,
  ): Promise<void> {
    const db = this.txHost.tx;
    const items = fields.items ?? [];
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

  private recordChange(before: PackageView | null, after: PackageView) {
    return this.audit.recordChange({
      entityType: 'Package',
      entityId: after.id,
      before: before && toCatalogAudit(before),
      after: toCatalogAudit(after),
    });
  }
}

const toItemData = (item: PackageItemFields, sortOrder: number) => ({
  ...item,
  sortOrder,
});

function toSummary({ items, ...fields }: PackageRecord) {
  const total = itemsTotal(
    items.map(({ quantity, unitPrice }) => ({
      quantity: quantity.toString(),
      unitPrice: unitPrice.toString(),
    })),
  );
  return {
    ...fields,
    ...toPeriodView(fields),
    price: fields.price.toFixed(2),
    itemsCount: items.length,
    estimatedItemsTotal: total.toString(),
  };
}

function toView(record: PackageRecord) {
  return {
    ...toSummary(record),
    items: record.items.map((item) => ({
      ...item,
      quantity: item.quantity.toString(),
      unitPrice: item.unitPrice.toFixed(2),
      volume: item.volume?.toString() ?? null,
    })),
  };
}

type PackageView = ReturnType<typeof toView>;
