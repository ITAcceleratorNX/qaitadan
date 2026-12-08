import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import {
  createEmployee,
  createPackage,
  createService,
} from '../support/factories';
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

/** Поля услуги и состав пакета — в catalog-items.e2e-spec.ts. */
describe('Каталог: общие правила услуг и пакетов (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let sales: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    const service = await createService(t.prisma, { directionId: null });
    NEW_PACKAGE.items = [
      {
        ...MANUAL_ITEM,
        source: 'CATALOG',
        serviceId: service.id,
      } as typeof MANUAL_ITEM,
    ];
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
    sales = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.SALES_HEAD),
    );
  });

  afterAll(async () => {
    await t.close();
  });

  const names = async (path: string) =>
    dataOf<Page<CatalogView>>(await ops.get(path).expect(200)).items.map(
      ({ name }) => name,
    );

  /** Одинаковые правила услуг и пакетов проверяет один набор тестов. */
  describe.each([
    {
      section: '/catalog/services',
      entity: 'Service',
      valid: NEW_SERVICE,
      price: 'unitPrice',
      create: (overrides?: object) => createService(t.prisma, overrides),
    },
    {
      section: '/catalog/packages',
      entity: 'Package',
      valid: NEW_PACKAGE,
      price: 'price',
      create: (overrides?: object) => createPackage(t.prisma, overrides),
    },
  ])('$section', ({ section, entity, valid, price, create }) => {
    it('читают все, а меняет только опер. директор', async () => {
      const { id } = await create();

      await sales.get(`${section}/${id}`).expect(200);
      await sales.post(section, valid).expect(403);
      await sales
        .patch(`${section}/${id}`, { name: 'Взлом', version: 1 })
        .expect(403);
      await sales.post(`${section}/${id}/archive`).expect(403);
    });

    it('список отдаётся страницами', async () => {
      for (const name of ['А', 'Б', 'В']) {
        await create({ name: `Страница ${name}` });
      }
      const page = async (n: number) =>
        dataOf<Page<CatalogView>>(
          await ops.get(`${section}?q=страница&limit=2&page=${n}`).expect(200),
        );

      const [first, second] = [await page(1), await page(2)];

      expect(first.meta).toEqual({ total: 3, page: 1, limit: 2 });
      expect([...first.items, ...second.items].map((i) => i.name)).toEqual([
        'Страница А',
        'Страница Б',
        'Страница В',
      ]);
      await ops.get(`${section}?limit=101`).expect(400);
    });

    it('фильтр по направлению показывает и общие записи, а поиск действует вместе с ним', async () => {
      const directionIds = t.directions;
      await create({ name: 'Фильтр общий', directionId: null });
      await create({ name: 'Фильтр Q', directionId: directionIds.QAITADAN });
      await create({ name: 'Фильтр A', directionId: directionIds.ADWAVE });
      await create({ name: 'Другое A', directionId: directionIds.ADWAVE });

      expect(
        await names(`${section}?q=фильтр&directionId=${directionIds.ADWAVE}`),
      ).toEqual(['Фильтр A', 'Фильтр общий']);
      expect(await names(`${section}?q=фильтр`)).toHaveLength(3);
    });

    it('архивирует и восстанавливает; фильтр списка по статусу', async () => {
      const { id, name } = await create({ name: `${entity} для архива` });
      const search = `${section}?q=для архива`;

      const archived = await ops.post(`${section}/${id}/archive`).expect(200);
      expect(dataOf<CatalogView>(archived)).toMatchObject({
        isActive: false,
        version: 2,
      });
      expect(await names(search)).toEqual([]);
      expect(await names(`${search}&status=archived`)).toEqual([name]);

      await ops.post(`${section}/${id}/restore`).expect(200);
      expect(await names(search)).toEqual([name]);
      expect(await auditChanges(t, entity, id)).toEqual([
        { isActive: { from: true, to: false } },
        { isActive: { from: false, to: true } },
      ]);
    });

    it('из двух одновременных правок сохраняется одна, вторая получает 409 (DATA-5)', async () => {
      const { id } = await create();
      const rename = (name: string) =>
        ops.patch(`${section}/${id}`, { name, version: 1 });

      const responses = await Promise.all([rename('Один'), rename('Два')]);

      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
      const [saved, rejected] = [...responses].sort(
        (a, b) => a.status - b.status,
      );
      if (!saved || !rejected) throw new Error('two responses expected');
      expect(errorOf(rejected).code).toBe('CONCURRENT_MODIFICATION');
      const current = dataOf<CatalogView>(await ops.get(`${section}/${id}`));
      expect(current).toMatchObject({
        name: dataOf<CatalogView>(saved).name,
        version: 2,
      });
      expect(await auditChanges(t, entity, id)).toHaveLength(1);
    });

    it('без version не сохраняет, несуществующая запись — 404', async () => {
      const { id } = await create();

      await ops.patch(`${section}/${id}`, { name: 'Без версии' }).expect(400);
      for (const response of [
        await ops.get(`${section}/${ANY_ID}`),
        await ops.patch(`${section}/${ANY_ID}`, { name: 'X', version: 1 }),
        await ops.post(`${section}/${ANY_ID}/archive`),
      ]) {
        expect(response.status).toBe(404);
        expect(errorOf(response)).toMatchObject({
          code: 'NOT_FOUND',
          requestId: response.headers['x-request-id'] as string,
        });
      }
    });

    it('null в обязательном поле и неверная сумма — 400, а не 500 (ARCH-10, DATA-1)', async () => {
      const { id } = await create();

      for (const change of [
        { name: null },
        { name: '   ' },
        { name: 'я'.repeat(201) },
        { [price]: 150000 },
        { [price]: '-1' },
        { [price]: '1.234' },
        { [price]: '1e5' },
        { directionId: 'ADWAVE' },
        { validFrom: '2026-02-30' },
        { isActive: false },
      ]) {
        const response = await ops.patch(`${section}/${id}`, {
          ...change,
          version: 1,
        });
        expect([change, response.status]).toEqual([change, 400]);
      }
    });

    it('период «с» позже «по» — 422, даже если меняется только одна дата', async () => {
      const response = await ops
        .post(section, {
          ...valid,
          validFrom: '2026-12-31',
          validTo: '2026-12-31',
        })
        .expect(201);
      const { id, version } = dataOf<CatalogView>(response);

      const rejected = await ops
        .patch(`${section}/${id}`, { validFrom: '2027-01-01', version })
        .expect(422);

      expect(errorOf(rejected).code).toBe('VALID_PERIOD_INVALID');
      await ops
        .patch(`${section}/${id}`, {
          validFrom: '2027-01-01',
          validTo: null,
          version,
        })
        .expect(200);
    });

    it('выбрать можно только действующие записи, но прежние ссылки после архива остаются', async () => {
      const direction = await t.prisma.direction.create({
        data: {
          code: `OLD_${entity.toUpperCase()}`,
          name: `Старое направление ${entity}`,
          color: '#000000',
          contractNumberPrefix: entity === 'Service' ? 'OS' : 'OP',
          requiresStrategySession: false,
          teamAssignmentMode: 'TEAM_LEADS',
          prolongationOwnerRole: { connect: { code: 'TEAM_LEAD' } },
        },
      });
      const employee = await createEmployee(t.prisma);
      const links = {
        directionId: direction.id,
        responsibleEmployeeId: employee.id,
      };
      const response = await ops
        .post(section, { ...valid, ...links })
        .expect(201);
      const { id, version } = dataOf<CatalogView>(response);
      await t.prisma.direction.update({
        where: { id: direction.id },
        data: { isActive: false },
      });
      await t.prisma.employee.update({
        where: { id: employee.id },
        data: { isActive: false },
      });

      await ops
        .patch(`${section}/${id}`, { name: 'Новое имя', ...links, version })
        .expect(200);
      for (const [link, code] of [
        [{ directionId: direction.id }, 'DIRECTION_NOT_AVAILABLE'],
        [{ directionId: ANY_ID }, 'DIRECTION_NOT_AVAILABLE'],
        [{ responsibleEmployeeId: employee.id }, 'EMPLOYEE_NOT_AVAILABLE'],
        [{ responsibleEmployeeId: ANY_ID }, 'EMPLOYEE_NOT_AVAILABLE'],
      ] as const) {
        const rejected = await ops.post(section, { ...valid, ...link });
        expect([rejected.status, errorOf(rejected).code]).toEqual([422, code]);
      }
    });

    it('в журнале нет имени ответственного, только id (§12.4)', async () => {
      const employee = await createEmployee(t.prisma, {
        fullName: `Секретная Фамилия ${entity}`,
      });
      const { id } = await create();

      await ops
        .patch(`${section}/${id}`, {
          responsibleEmployeeId: employee.id,
          version: 1,
        })
        .expect(200);

      const changes = await auditChanges(t, entity, id);
      expect(changes).toEqual([
        { responsibleEmployeeId: { from: null, to: employee.id } },
      ]);
    });
  });
});
