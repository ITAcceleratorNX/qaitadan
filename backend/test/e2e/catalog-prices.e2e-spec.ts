import { salesActor, salesDeal, MANUAL_PROPOSAL } from '../support/sales';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { createService } from '../support/factories';
import { type ApiClient, clientFor, dataOf, loginAs } from '../support/http';

interface Price {
  id: string;
  amount: string | null;
  validFrom: string;
  validTo: string | null;
  createdById: string | null;
  createdByName: string | null;
}
interface Service {
  id: string;
  version: number;
  unitPrice: string | null;
  specializationIds: string[];
}
interface Page<T> {
  items: T[];
}
const fields = {
  name: 'Версионная услуга',
  type: 'MONTHLY',
  billingUnit: 'месяц',
};

describe('ТЗ03: версии цен и состав пакетов', () => {
  let t: TestApp;
  let ops: ApiClient;
  beforeAll(async () => {
    t = await createTestApp();
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
  });
  afterAll(async () => {
    await t.close();
  });

  it('различает отсутствие цены и ноль, закрывает периоды, выбирает по дате и ID', async () => {
    const service = dataOf<Service>(
      await ops
        .post('/catalog/services', { ...fields, priceValidFrom: '2020-01-01' })
        .expect(201),
    );
    expect(service.unitPrice).toBeNull();
    await ops
      .patch(`/catalog/services/${service.id}`, {
        version: 1,
        unitPrice: '0',
        priceValidFrom: '2021-01-01',
      })
      .expect(200);
    await ops
      .patch(`/catalog/services/${service.id}`, {
        version: 2,
        unitPrice: '123.45',
        priceValidFrom: '2090-01-01',
      })
      .expect(200);
    expect(
      dataOf<Service>(
        await ops.get(`/catalog/services/${service.id}`).expect(200),
      ).unitPrice,
    ).toBe('0.00');
    const path = `/catalog/services/${service.id}/prices`;
    const history = dataOf<Page<Price>>(await ops.get(path).expect(200)).items;
    expect(history.map((p) => [p.amount, p.validFrom, p.validTo])).toEqual([
      ['123.45', '2090-01-01', null],
      ['0.00', '2021-01-01', '2089-12-31'],
      [null, '2020-01-01', '2020-12-31'],
    ]);
    expect(history.every((p) => p.createdById !== null)).toBe(true);
    const author = await t.prisma.user.findUniqueOrThrow({
      where: { id: history[0]?.createdById ?? '' },
      select: { fullName: true },
    });
    expect(history.map((p) => p.createdByName)).toEqual(
      history.map(() => author.fullName),
    );
    expect(
      dataOf<Page<Price>>(await ops.get(`${path}?date=2020-12-31`).expect(200))
        .items[0]?.amount,
    ).toBeNull();
    expect(
      dataOf<Page<Price>>(await ops.get(`${path}?date=2021-01-01`).expect(200))
        .items[0]?.amount,
    ).toBe('0.00');
    expect(
      dataOf<Price>(await ops.get(`${path}/${history[0]?.id}`).expect(200)),
    ).toMatchObject({ amount: '123.45', createdByName: author.fullName });
    await ops
      .patch(`/catalog/services/${service.id}`, {
        version: 3,
        unitPrice: '42',
        priceValidFrom: '2021-01-01',
      })
      .expect(409);
    expect(
      dataOf<Service>(await ops.get(`/catalog/services/${service.id}`)).version,
    ).toBe(3);
    const other = await createService(t.prisma);
    await ops
      .get(`/catalog/services/${other.id}/prices/${history[0]?.id}`)
      .expect(404);
  });

  it('не создаёт лишнюю версию для той же Decimal-суммы, может очистить цену', async () => {
    const service = dataOf<Service>(
      await ops
        .post('/catalog/services', {
          ...fields,
          unitPrice: '1',
          priceValidFrom: '2020-01-01',
        })
        .expect(201),
    );
    await ops
      .patch(`/catalog/services/${service.id}`, {
        version: 1,
        unitPrice: '1.00',
      })
      .expect(200);
    expect(
      await t.prisma.catalogPriceVersion.count({
        where: { serviceId: service.id },
      }),
    ).toBe(1);
    const result = await ops
      .patch(`/catalog/services/${service.id}`, {
        version: 2,
        unitPrice: null,
        priceValidFrom: '2021-01-01',
      })
      .expect(200);
    expect(dataOf<Service>(result).unitPrice).toBeNull();
  });

  it('проверяет направления требуемых специализаций', async () => {
    const spec = await t.prisma.specialization.create({
      data: {
        name: 'Только ADWAVE',
        directions: { create: { directionId: t.directions.ADWAVE } },
      },
    });
    await ops
      .post('/catalog/services', { ...fields, specializationIds: [spec.id] })
      .expect(422);
    const result = await ops
      .post('/catalog/services', {
        ...fields,
        directionId: t.directions.ADWAVE,
        specializationIds: [spec.id],
      })
      .expect(201);
    expect(dataOf<Service>(result).specializationIds).toEqual([spec.id]);
  });

  it('требует каталоговую услугу, запрещает дубли и наследует единицу', async () => {
    const unit = await t.prisma.workUnit.findFirstOrThrow();
    const service = await createService(t.prisma, {
      workUnitId: unit.id,
      baseVolume: '1',
    });
    const item = {
      source: 'CATALOG',
      serviceId: service.id,
      name: 'Услуга',
      unitPrice: '0',
      volume: '2',
    };
    await ops
      .post('/catalog/packages', {
        name: 'Ручной',
        items: [{ source: 'MANUAL', name: 'Строка', unitPrice: '0' }],
      })
      .expect(400);
    await ops
      .post('/catalog/packages', { name: 'Дубли', items: [item, item] })
      .expect(409);
    const pkg = dataOf<{
      id: string;
      price: string | null;
      items: { workUnit: { id: string } }[];
    }>(
      await ops
        .post('/catalog/packages', { name: 'Без цены', items: [item] })
        .expect(201),
    );
    expect(pkg.price).toBeNull();
    expect(pkg.items[0]?.workUnit.id).toBe(unit.id);
    await ops
      .patch(`/catalog/packages/${pkg.id}`, {
        version: 1,
        price: '0',
        priceValidFrom: '2090-01-01',
      })
      .expect(200);
    expect(
      dataOf<Page<Price>>(
        await ops.get(`/catalog/packages/${pkg.id}/prices?date=2090-01-01`),
      ).items[0]?.amount,
    ).toBe('0.00');
    await ops.post(`/catalog/services/${service.id}/archive`).expect(200);
    expect(
      dataOf<{ isSelectable: boolean }>(
        await ops.get(`/catalog/packages/${pkg.id}`),
      ).isSelectable,
    ).toBe(false);
    const list = dataOf<Page<{ id: string }>>(
      await ops.get('/catalog/packages'),
    );
    expect(list.items.map((p) => p.id)).not.toContain(pkg.id);
    const { api, user } = await salesActor(t);
    const { deal } = await salesDeal(t, user.id, t.directions.ADWAVE);
    await t.prisma.deal.update({
      where: { id: deal.id },
      data: { stage: 'PROJECT_CALCULATION' },
    });
    await api
      .post(`/deals/${deal.id}/proposals`, {
        ...MANUAL_PROPOSAL,
        items: [
          { ...MANUAL_PROPOSAL.items[0], source: 'PACKAGE', packageId: pkg.id },
        ],
      })
      .expect(422);
  });
});
