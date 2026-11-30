import { Role } from '@prisma/client';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { createPackage, createService } from '../support/factories';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface ServiceView {
  id: string;
  name: string;
  unitPrice: string;
  isActive: boolean;
}

interface PackageView {
  id: string;
  price: string;
  estimatedItemsTotal: string;
  items: { id: string; source: string }[];
}

describe('Catalog: services and packages (e2e)', () => {
  let t: TestApp;
  let ops: AuthSession;
  let sales: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
    sales = await loginAs(t.server, t.prisma, Role.SALES_HEAD);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('услуги', () => {
    it('операционный директор создаёт услугу, цена возвращается строкой', async () => {
      const response = await request(t.server)
        .post(`${API}/catalog/services`)
        .set(ops.auth)
        .send({
          name: '  Таргет  ',
          type: 'MONTHLY',
          unitPrice: 200000,
          billingUnit: 'месяц',
        })
        .expect(201);

      const service = dataOf<ServiceView>(response);
      expect(service.name).toBe('Таргет');
      expect(service.unitPrice).toBe('200000');
      expect(service.isActive).toBe(true);
    });

    it('продажник читает справочник, но не может его менять', async () => {
      const service = await createService(t.prisma);

      await request(t.server)
        .get(`${API}/catalog/services/${service.id}`)
        .set(sales.auth)
        .expect(200);
      await request(t.server)
        .patch(`${API}/catalog/services/${service.id}`)
        .set(sales.auth)
        .send({ name: 'Взлом' })
        .expect(403);
    });

    it('архивирует и восстанавливает; фильтр списка по статусу', async () => {
      const service = await createService(t.prisma);

      await request(t.server)
        .post(`${API}/catalog/services/${service.id}/archive`)
        .set(ops.auth)
        .expect(201);
      const archived = await request(t.server)
        .get(`${API}/catalog/services?status=archived`)
        .set(ops.auth)
        .expect(200);
      expect(
        dataOf<{ items: ServiceView[] }>(archived).items.map((s) => s.id),
      ).toContain(service.id);

      await request(t.server)
        .post(`${API}/catalog/services/${service.id}/restore`)
        .set(ops.auth)
        .expect(201);
      const active = await request(t.server)
        .get(`${API}/catalog/services`)
        .set(ops.auth)
        .expect(200);
      expect(
        dataOf<{ items: ServiceView[] }>(active).items.map((s) => s.id),
      ).toContain(service.id);
    });

    it('ищет по названию без учёта регистра', async () => {
      await createService(t.prisma, { name: 'Уникальная Съёмка Reels' });

      const response = await request(t.server)
        .get(`${API}/catalog/services?q=съёмка reels`)
        .set(ops.auth)
        .expect(200);

      expect(
        dataOf<{ items: ServiceView[] }>(response).items.map((s) => s.name),
      ).toEqual(['Уникальная Съёмка Reels']);
    });

    it('отклоняет отрицательную цену и период «с» позже «по»', async () => {
      await request(t.server)
        .post(`${API}/catalog/services`)
        .set(ops.auth)
        .send({
          name: 'X',
          type: 'MONTHLY',
          unitPrice: -1,
          billingUnit: 'месяц',
        })
        .expect(400);
      await request(t.server)
        .post(`${API}/catalog/services`)
        .set(ops.auth)
        .send({
          name: 'X',
          type: 'MONTHLY',
          unitPrice: 1,
          billingUnit: 'месяц',
          validFrom: '2026-12-31',
          validTo: '2026-01-01',
        })
        .expect(400);
    });

    it('отвечает 404 с requestId для несуществующей услуги', async () => {
      const response = await request(t.server)
        .get(`${API}/catalog/services/00000000-0000-0000-0000-000000000000`)
        .set(ops.auth)
        .expect(404);

      expect(errorOf(response)).toMatchObject({ code: 'NOT_FOUND' });
      expect(errorOf(response).requestId).toBe(
        response.headers['x-request-id'],
      );
    });

    // ARCH-10: @IsOptional пропускает null — исправляется в PR-2
    it.failing('PATCH с name: null отвечает 400, а не 500', async () => {
      const service = await createService(t.prisma);

      await request(t.server)
        .patch(`${API}/catalog/services/${service.id}`)
        .set(ops.auth)
        .send({ name: null })
        .expect(400);
    });
  });

  describe('пакеты', () => {
    it('считает ориентировочную сумму позиций отдельно от цены пакета', async () => {
      const pkg = await createPackage(t.prisma);

      const response = await request(t.server)
        .get(`${API}/catalog/packages/${pkg.id}`)
        .set(sales.auth)
        .expect(200);

      const view = dataOf<PackageView>(response);
      expect(view.price).toBe('400000');
      expect(view.estimatedItemsTotal).toBe('210000.00');
      expect(view.items).toHaveLength(2);
    });

    it('не даёт ручной позиции ссылаться на услугу каталога', async () => {
      const pkg = await createPackage(t.prisma);
      const service = await createService(t.prisma);

      await request(t.server)
        .post(`${API}/catalog/packages/${pkg.id}/items`)
        .set(ops.auth)
        .send({
          source: 'MANUAL',
          serviceId: service.id,
          name: 'X',
          unitPrice: 1,
        })
        .expect(400);
    });

    it('оставляет в пакете хотя бы одну позицию', async () => {
      const pkg = await createPackage(t.prisma);
      const [first, second] = pkg.items;
      if (!first || !second) throw new Error('factory must create two items');

      await request(t.server)
        .delete(`${API}/catalog/packages/${pkg.id}/items/${first.id}`)
        .set(ops.auth)
        .expect(200);
      const response = await request(t.server)
        .delete(`${API}/catalog/packages/${pkg.id}/items/${second.id}`)
        .set(ops.auth)
        .expect(400);

      expect(errorOf(response).message).toMatch(/at least one item/);
    });

    it('изменение прайса не меняет позиции уже созданного пакета', async () => {
      const pkg = await createPackage(t.prisma);
      const catalogItem = pkg.items.find((i) => i.source === 'CATALOG');
      if (!catalogItem?.serviceId) throw new Error('catalog item expected');

      await request(t.server)
        .patch(`${API}/catalog/services/${catalogItem.serviceId}`)
        .set(ops.auth)
        .send({ unitPrice: 999999 })
        .expect(200);
      const response = await request(t.server)
        .get(`${API}/catalog/packages/${pkg.id}/estimated-total`)
        .set(ops.auth)
        .expect(200);

      expect(
        dataOf<{ estimatedItemsTotal: string }>(response).estimatedItemsTotal,
      ).toBe('210000.00');
    });
  });
});
