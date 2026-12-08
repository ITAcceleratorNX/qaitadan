import { Role } from '../support/roles';
import { createRole, loginWithRole } from '../support/role-settings';
import { type TestApp, createTestApp } from '../support/app';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface ServiceView {
  id: string;
  version: number;
  baseVolume: string | null;
}
const NEW_SERVICE = {
  name: 'Услуга',
  type: 'MONTHLY',
  unitPrice: '500.50',
  billingUnit: 'месяц',
};
const MANUAL_ITEM = { source: 'MANUAL', name: 'Аудит', unitPrice: '1000' };
const NEW_PACKAGE = { name: 'Старт', price: '400000' };

describe('Точность единиц работ (ТЗ03-01)', () => {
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

  it('проверяет точность услуги и позиций, сохраняя старые объёмы', async () => {
    const { id } = dataOf<{ id: string }>(
      await ops
        .post('/references/work-units', {
          name: 'Готовый баннер',
          code: 'READY_BANNER',
          quantityPrecision: 2,
        })
        .expect(201),
    );
    const validService = { ...NEW_SERVICE, workUnitId: id, baseVolume: '2.25' };
    const before = dataOf<ServiceView>(
      await ops.post('/catalog/services', validService).expect(201),
    );
    const tooPrecise = await ops
      .post('/catalog/services', {
        ...validService,
        workUnitId: id.toUpperCase(),
        baseVolume: '2.251',
      })
      .expect(422);
    expect(errorOf(tooPrecise).code).toBe('WORK_QUANTITY_PRECISION_INVALID');

    const unit = await ops
      .patch(`/references/work-units/${id}`, { quantityPrecision: 0 })
      .expect(200);
    expect(dataOf(unit)).toMatchObject({
      quantityPrecision: 0,
      quantityType: 'INTEGER',
    });
    const unchanged = await ops
      .patch(`/catalog/services/${before.id}`, {
        version: before.version,
        name: 'Архивный объём сохраняется',
      })
      .expect(200);
    const current = dataOf<ServiceView>(unchanged);
    expect(current.baseVolume).toBe('2.25');
    expect(
      errorOf(
        await ops
          .patch(`/catalog/services/${before.id}`, {
            version: current.version,
            baseVolume: '2.5',
          })
          .expect(422),
      ).code,
    ).toBe('WORK_QUANTITY_PRECISION_INVALID');

    const packageWithVolume = (volume: string) => ({
      ...NEW_PACKAGE,
      items: [
        {
          ...MANUAL_ITEM,
          source: 'CATALOG',
          serviceId: before.id,
          workUnitId: id,
          volume,
        },
      ],
    });
    expect(
      errorOf(
        await ops
          .post('/catalog/packages', packageWithVolume('1.5'))
          .expect(422),
      ).code,
    ).toBe('WORK_QUANTITY_PRECISION_INVALID');
    await ops.post('/catalog/packages', packageWithVolume('2')).expect(201);
  });
  it('роль для справочников может создавать единицы и специализации без финансовых прав', async () => {
    const { id } = await createRole(ops, {
      grants: [{ resource: 'references', level: 'WRITE', scope: 'ALL' }],
    });
    const { api } = await loginWithRole(t, id);
    await api
      .post('/references/work-units', {
        code: 'PLANNED_ITEM',
        name: 'Плановая единица',
        quantityPrecision: 0,
      })
      .expect(201);
    await api
      .post('/specializations', {
        code: 'EDITORIAL',
        name: 'Редактор',
        directionIds: [t.directions.QAITADAN],
      })
      .expect(201);
    await api.get('/role-rate-cards').expect(403);

    const { api: restricted } = await loginWithRole(
      t,
      (
        await createRole(ops, {
          grants: [{ resource: 'references', level: 'READ', scope: 'ALL' }],
        })
      ).id,
    );
    await restricted.get('/references/work-units').expect(200);
    await restricted.post('/references/work-units', {}).expect(403);
    await restricted.post('/specializations', {}).expect(403);
  });
});
