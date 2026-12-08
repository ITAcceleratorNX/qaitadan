import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import { createPackage, createService } from '../support/factories';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface CatalogView {
  id: string;
  name: string;
  isActive: boolean;
  version: number;
  direction: { code: string } | null;
  workUnit: { code: string } | null;
}

interface ServiceView extends CatalogView {
  unitPrice: string;
  baseVolume: string | null;
}

interface PackageView extends CatalogView {
  price: string;
  itemsCount: number;
  estimatedItemsTotal: string;
  items: {
    name: string;
    quantity: string;
    unitPrice: string;
    volume: string | null;
    workUnit: { code: string } | null;
  }[];
}

interface Page<T> {
  items: T[];
  meta: { total: number; page: number; limit: number };
}

const ANY_ID = '00000000-0000-4000-8000-000000000000';
const NEW_SERVICE = {
  name: 'Таргет',
  type: 'MONTHLY',
  unitPrice: '200000.50',
  billingUnit: 'месяц',
};
const MANUAL_ITEM = { source: 'MANUAL', name: 'Аудит', unitPrice: '1000' };
const NEW_PACKAGE = { name: 'Старт', price: '400000', items: [MANUAL_ITEM] };

/** Общие правила услуг и пакетов — в catalog.e2e-spec.ts. */
describe('Каталог: поля услуги и состав пакета (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let sales: ApiClient;
  let workUnitId: string;
  let catalogItem: typeof MANUAL_ITEM & { serviceId: string };

  beforeAll(async () => {
    t = await createTestApp();
    const service = await createService(t.prisma, { directionId: null });
    catalogItem = {
      ...MANUAL_ITEM,
      source: 'CATALOG',
      serviceId: service.id,
      unitPrice: '0',
    };
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
    sales = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.SALES_HEAD),
    );
    ({ id: workUnitId } = await t.prisma.workUnit.findUniqueOrThrow({
      where: { code: 'REELS' },
    }));
  });

  afterAll(async () => {
    await t.close();
  });

  describe('услуги', () => {
    it('создаётся с ценой строкой, единицей и плановым объёмом; создание есть в журнале', async () => {
      const response = await ops
        .post('/catalog/services', {
          ...NEW_SERVICE,
          name: '  Таргет  ',
          description: '   ',
          directionId: t.directions.ADWAVE,
          workUnitId,
          baseVolume: '8.5',
        })
        .expect(201);

      const service = dataOf<ServiceView>(response);
      expect(service).toMatchObject({
        name: 'Таргет',
        description: null,
        unitPrice: '200000.50',
        baseVolume: '8.5',
        direction: { code: 'ADWAVE' },
        workUnit: { code: 'REELS' },
        isActive: true,
        version: 1,
      });
      expect(
        await t.prisma.auditLog.count({
          where: {
            entityType: 'Service',
            entityId: service.id,
            action: 'CREATE',
          },
        }),
      ).toBe(1);
    });

    it('самая большая сумма сохраняется без потери точности', async () => {
      const response = await ops
        .post('/catalog/services', {
          ...NEW_SERVICE,
          unitPrice: '999999999999.99',
        })
        .expect(201);

      expect(dataOf<ServiceView>(response).unitPrice).toBe('999999999999.99');
    });

    it('объёма без единицы работ не бывает', async () => {
      const service = await createService(t.prisma, {
        workUnitId,
        baseVolume: '8',
      });

      const created = await ops.post('/catalog/services', {
        ...NEW_SERVICE,
        baseVolume: '8',
      });
      const cleared = await ops.patch(`/catalog/services/${service.id}`, {
        workUnitId: null,
        version: 1,
      });

      for (const response of [created, cleared]) {
        expect([response.status, errorOf(response).code]).toEqual([
          422,
          'VOLUME_UNIT_REQUIRED',
        ]);
      }
    });
  });

  describe('пакеты', () => {
    const update = async (id: string, change: object) =>
      dataOf<PackageView>(
        await ops
          .patch(`/catalog/packages/${id}`, { ...change, version: 1 })
          .expect(200),
      );

    it('сумма позиций считается точно и не зависит от цены пакета', async () => {
      const response = await ops
        .post('/catalog/packages', {
          ...NEW_PACKAGE,
          items: [
            catalogItem,
            { ...MANUAL_ITEM, quantity: '3', unitPrice: '0.10' },
            { ...MANUAL_ITEM, unitPrice: '0.20' },
          ],
        })
        .expect(201);

      expect(dataOf<PackageView>(response)).toMatchObject({
        price: '400000.00',
        itemsCount: 3,
        // 3 * 0.1 + 0.2 на float — 0.5000000000000001
        estimatedItemsTotal: '0.50',
      });
    });

    it('в списке есть число позиций и их сумма, но не сам состав', async () => {
      await createPackage(t.prisma, { name: 'Пакет в списке' });

      const { items } = dataOf<Page<PackageView>>(
        await sales.get('/catalog/packages?q=Пакет в списке').expect(200),
      );

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        itemsCount: 2,
        estimatedItemsTotal: '210000.00',
      });
      expect(items[0]).not.toHaveProperty('items');
    });

    it('состав заменяется целиком и сохраняет порядок; в журнале — одна запись', async () => {
      const pkg = await createPackage(t.prisma);
      const item = { ...MANUAL_ITEM, workUnitId, volume: '12' };

      const updated = await update(pkg.id, {
        items: [
          { ...item, name: 'Второе стало первым' },
          { ...catalogItem, name: 'Новое' },
        ],
      });

      expect(updated.items).toEqual([
        expect.objectContaining({
          name: 'Второе стало первым',
          quantity: '1',
          unitPrice: '1000.00',
          volume: '12',
          workUnit: expect.objectContaining({ code: 'REELS' }) as unknown,
        }),
        expect.objectContaining({ name: 'Новое' }),
      ]);
      expect(
        await t.prisma.packageItem.count({ where: { packageId: pkg.id } }),
      ).toBe(2);
      expect(await auditChanges(t, 'Package', pkg.id)).toHaveLength(1);
    });

    it('без items состав не меняется', async () => {
      const pkg = await createPackage(t.prisma);

      const updated = await update(pkg.id, { price: '1' });

      expect(updated).toMatchObject({ price: '1.00', itemsCount: 2 });
    });

    it('если состав не сохранился, пакет не меняется совсем', async () => {
      const pkg = await createPackage(t.prisma);

      await ops
        .patch(`/catalog/packages/${pkg.id}`, {
          name: 'Не сохранится',
          items: [{ ...MANUAL_ITEM, source: 'CATALOG' }],
          version: 1,
        })
        .expect(422);

      expect(
        dataOf<PackageView>(await ops.get(`/catalog/packages/${pkg.id}`)),
      ).toMatchObject({ name: pkg.name, itemsCount: 2, version: 1 });
    });

    it('нужна хотя бы одна позиция, а количество больше нуля', async () => {
      for (const items of [
        [],
        null,
        [{ ...MANUAL_ITEM, quantity: '0' }],
        [{ ...MANUAL_ITEM, quantity: null }],
        [{ ...MANUAL_ITEM, unitPrice: 1000 }],
        Array.from({ length: 101 }, () => MANUAL_ITEM),
      ]) {
        await ops
          .post('/catalog/packages', { ...NEW_PACKAGE, items })
          .expect(400);
      }
    });

    it('позиция каталога ссылается на услугу, ручная — нет; объёму нужна единица', async () => {
      const service = await createService(t.prisma);
      const archived = await createService(t.prisma, { isActive: false });
      const incompleteItem = { ...MANUAL_ITEM, source: 'CATALOG' };

      for (const [item, code] of [
        [incompleteItem, 'PACKAGE_ITEM_SERVICE_INVALID'],
        [
          { ...MANUAL_ITEM, serviceId: service.id },
          'PACKAGE_ITEM_SERVICE_INVALID',
        ],
        [{ ...incompleteItem, serviceId: ANY_ID }, 'SERVICE_NOT_AVAILABLE'],
        [
          { ...incompleteItem, serviceId: archived.id },
          'SERVICE_NOT_AVAILABLE',
        ],
        [{ ...MANUAL_ITEM, volume: '5' }, 'VOLUME_UNIT_REQUIRED'],
        [{ ...MANUAL_ITEM, workUnitId: ANY_ID }, 'WORK_UNIT_NOT_AVAILABLE'],
      ] as const) {
        const response = await ops.post('/catalog/packages', {
          ...NEW_PACKAGE,
          items: item.source === 'CATALOG' ? [item] : [catalogItem, item],
        });
        expect([item, response.status, errorOf(response).code]).toEqual([
          item,
          422,
          code,
        ]);
      }
    });

    it('услуга, которая уже есть в пакете, остаётся и после архива', async () => {
      const pkg = await createPackage(t.prisma);
      const serviceId = pkg.items[0]?.serviceId;
      if (!serviceId) throw new Error('catalog item expected');
      await ops.post(`/catalog/services/${serviceId}/archive`).expect(200);

      const updated = await update(pkg.id, {
        items: [{ ...MANUAL_ITEM, source: 'CATALOG', serviceId }],
      });

      expect(updated.itemsCount).toBe(1);
    });

    it('изменение услуги не меняет позиции уже созданного пакета', async () => {
      const pkg = await createPackage(t.prisma);
      const serviceId = pkg.items[0]?.serviceId;
      if (!serviceId) throw new Error('catalog item expected');

      await ops
        .patch(`/catalog/services/${serviceId}`, {
          name: 'Другое название',
          unitPrice: '999999',
          version: 1,
        })
        .expect(200);

      const view = dataOf<PackageView>(
        await ops.get(`/catalog/packages/${pkg.id}`),
      );
      expect(view.estimatedItemsTotal).toBe('210000.00');
      expect(view.items[0]?.name).toBe(pkg.items[0]?.name);
    });
  });
});
