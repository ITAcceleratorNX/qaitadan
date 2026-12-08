import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import { assertSelectable } from '../../../platform/records';
import { assertWorkQuantities, type WorkQuantity } from './work-quantities';

type Ids = readonly (string | null | undefined)[];
interface CatalogLinks {
  readonly serviceIds: Ids;
  readonly packageIds: Ids;
  readonly workUnitIds: Ids;
}
const present = (ids: Ids) => ids.filter((id): id is string => !!id);

/** Публичный фасад выбора каталога: чужие модули не читают внутренние таблицы справочников. */
@Injectable()
export class CatalogSelection {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  assertQuantities(
    items: readonly WorkQuantity[],
    before?: readonly WorkQuantity[],
  ) {
    return assertWorkQuantities(this.txHost.tx, items, before);
  }

  async assertLinks(
    directionId: string | null,
    after: CatalogLinks,
    before?: CatalogLinks,
  ): Promise<void> {
    const db = this.txHost.tx;
    await assertSelectable(
      db.service,
      'SERVICE_NOT_AVAILABLE',
      after.serviceIds,
      before?.serviceIds,
    );
    await assertSelectable(
      db.package,
      'PACKAGE_NOT_AVAILABLE',
      after.packageIds,
      before?.packageIds,
    );
    await assertSelectable(
      db.workUnit,
      'WORK_UNIT_NOT_AVAILABLE',
      after.workUnitIds,
      before?.workUnitIds,
    );
    // Прежние ссылки остаются при архиве или изменении настроек каталога: это уже снимки.
    const addedServices = present(after.serviceIds).filter(
      (id) => !before?.serviceIds.includes(id),
    );
    const addedPackages = present(after.packageIds).filter(
      (id) => !before?.packageIds.includes(id),
    );
    const unavailablePackages = await db.package.count({
      where: {
        id: { in: addedPackages },
        OR: [
          { items: { none: { source: 'CATALOG' } } },
          { items: { some: { service: { isActive: false } } } },
        ],
      },
    });
    if (unavailablePackages) throw new DomainError('PACKAGE_NOT_AVAILABLE');
    const mismatched = await Promise.all([
      db.service.count({
        where: {
          id: { in: addedServices },
          directionId: { not: directionId },
          NOT: { directionId: null },
        },
      }),
      db.package.count({
        where: {
          id: { in: addedPackages },
          directionId: { not: directionId },
          NOT: { directionId: null },
        },
      }),
    ]);
    if (mismatched.some((count) => count > 0))
      throw new DomainError('CATALOG_DIRECTION_MISMATCH');
  }
}
