import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface SpecializationView {
  id: string;
  code: string | null;
  name: string;
  isActive: boolean;
  isSystem: boolean;
  directionIds: string[];
}

describe('Специализации (e2e, ТЗ №2, Т8)', () => {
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

  const list = async (query = '') =>
    dataOf<{ items: SpecializationView[]; meta: { total: number } }>(
      await ops.get(`/specializations?${query}`).expect(200),
    );

  /** Специализации нового сотрудника с такими названиями. */
  async function assignNames(specializations: string[]) {
    const response = await ops
      .post('/employees', {
        fullName: 'Айгуль Тестова',
        category: 'STAFF',
        directionIds: [t.directions.QAITADAN],
        specializations,
      })
      .expect(201);
    return dataOf<{ specializations: { id: string; name: string }[] }>(
      response,
    ).specializations.map(({ id, name }) => ({ id, name }));
  }

  it('специализации с кодами есть сразу', async () => {
    const { items, meta } = await list('q=СМ&limit=1');

    expect(meta.total).toBe(0);
    expect(items).toEqual([]);
    expect(
      (await list()).items
        .filter(({ isSystem }) => isSystem)
        .map(({ code, name }) => [code, name]),
    ).toEqual(
      expect.arrayContaining([
        ['TARGETOLOGIST', 'Таргетолог'],
        ['SMM', 'SMM'],
        ['DESIGNER', 'Дизайнер'],
        ['VIDEOGRAPHER', 'Видеограф'],
        ['VIDEO_EDITOR', 'Монтажёр'],
        ['WEB_DEVELOPER', 'Сайтолог'],
      ]),
    );
  });

  it('регистр, пробелы и буква «ё» не создают дубликат специализации с кодом', async () => {
    const before = await t.prisma.specialization.count();

    const assigned = await assignNames([' smm ', 'SMM', 'монтажер']);

    expect(assigned.map(({ name }) => name).sort()).toEqual([
      'SMM',
      'Монтажёр',
    ]);
    expect(await t.prisma.specialization.count()).toBe(before);
  });

  it('знаки % и _ в названии — обычные символы, а не шаблон поиска', async () => {
    const assigned = await assignNames(['S_M', '%']);

    expect(assigned.map(({ name }) => name).sort()).toEqual(['%', 'S_M']);
  });

  it('новая специализация без кода; её создание есть в журнале', async () => {
    const [created] = await assignNames(['Копирайтер']);
    if (!created) throw new Error('specialization expected');

    expect((await list('q=копирайтер')).items).toEqual([
      {
        ...created,
        code: null,
        isActive: true,
        isSystem: false,
        directionIds: [],
      },
    ]);
    expect(
      await t.prisma.auditLog.count({
        where: {
          entityType: 'Specialization',
          entityId: created.id,
          action: 'CREATE',
        },
      }),
    ).toBe(1);
  });

  it('если сотрудник не сохранился, новой специализации тоже нет', async () => {
    await ops
      .post('/employees', {
        fullName: 'Айгуль Тестова',
        category: 'STAFF',
        isOrganization: true,
        specializations: ['Не должна появиться'],
      })
      .expect(422);

    expect((await list('q=не должна&status=all')).meta.total).toBe(0);
  });

  it('специализацию без кода можно переименовать и отправить в архив', async () => {
    const [created] = await assignNames(['Контнет']);
    if (!created) throw new Error('specialization expected');
    const path = `/specializations/${created.id}`;

    await ops.patch(path, { name: ' Контент ' }).expect(200);
    await ops.post(`${path}/archive`).expect(200);
    expect((await list('q=контент')).items).toEqual([]);
    await ops.post(`${path}/restore`).expect(200);

    expect((await list('q=контент')).items).toEqual([
      {
        id: created.id,
        code: null,
        name: 'Контент',
        isActive: true,
        isSystem: false,
        directionIds: [],
      },
    ]);
    expect(await auditChanges(t, 'Specialization', created.id)).toHaveLength(3);
    await ops.patch(path, { name: null }).expect(400);
    await ops.patch(path, { code: 'SMM' }).expect(400);
    await ops.patch(path, { name: 'SMM' }).expect(409);
  });

  it('создаёт специализацию с кодом и фильтрует по направлению и активности', async () => {
    const created = dataOf<SpecializationView>(
      await ops
        .post('/specializations', {
          name: 'Инфлюенс-маркетолог',
          code: 'INFLUENCE_MARKETER',
          directionIds: [t.directions.ADWAVE],
        })
        .expect(201),
    );
    const path = `/specializations/${created.id}`;
    const filtered = (directionId: string) =>
      list(`q=инфлюенс&directionId=${directionId}`);
    expect((await filtered(t.directions.ADWAVE)).items).toEqual([created]);
    expect((await filtered(t.directions.QAITADAN)).items).toEqual([]);

    await ops
      .patch(path, { directionIds: [t.directions.ADWAVE, t.directions.ADWAVE] })
      .expect(400);
    const missing = await ops
      .patch(path, { directionIds: ['00000000-0000-4000-8000-000000000000'] })
      .expect(422);
    expect(errorOf(missing).code).toBe('DIRECTION_NOT_AVAILABLE');
    await ops.patch(path, { directionIds: [] }).expect(200);
    expect((await filtered(t.directions.QAITADAN)).items).toHaveLength(1);
    await ops.post(`${path}/archive`).expect(200);
    expect((await filtered(t.directions.QAITADAN)).items).toEqual([]);
    expect(await auditChanges(t, 'Specialization', created.id)).toEqual([
      { directionIds: { from: [t.directions.ADWAVE], to: [] } },
      { isActive: { from: true, to: false } },
    ]);
    expect(
      await t.prisma.auditLog.count({
        where: {
          entityType: 'Specialization',
          entityId: created.id,
          action: 'CREATE',
        },
      }),
    ).toBe(1);
  });

  it('настраивает направления системной специализации без изменения её имени', async () => {
    const smm = await t.prisma.specialization.findUniqueOrThrow({
      where: { code: 'SMM' },
    });
    const path = `/specializations/${smm.id}`;
    await ops.patch(path, { directionIds: [t.directions.ADWAVE] }).expect(200);
    expect(
      (await list(`q=SMM&directionId=${t.directions.QAITADAN}`)).items,
    ).toEqual([]);
    await ops.patch(path, { directionIds: [] }).expect(200);
  });

  it('имя и активность системной специализации защищены', async () => {
    const smm = await t.prisma.specialization.findUniqueOrThrow({
      where: { code: 'SMM' },
    });
    const path = `/specializations/${smm.id}`;

    for (const response of [
      await ops.patch(path, { name: 'Другое' }),
      await ops.post(`${path}/archive`),
    ]) {
      expect([response.status, errorOf(response).code]).toEqual([
        422,
        'SYSTEM_SPECIALIZATION_PROTECTED',
      ]);
    }
    expect(
      await t.prisma.specialization.findUniqueOrThrow({
        where: { code: 'SMM' },
      }),
    ).toEqual(smm);
  });
});
