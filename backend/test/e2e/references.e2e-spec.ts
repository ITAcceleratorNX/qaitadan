import { Role } from '../support/roles';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface Reference {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

interface PageOf<T> {
  items: T[];
  meta: { total: number; page: number; limit: number };
}

const ANY_ID = '00000000-0000-4000-8000-000000000000';

describe('Справочники (e2e)', () => {
  let t: TestApp;
  let ops: AuthSession;
  let ceo: AuthSession;
  let performer: AuthSession;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
    ceo = await loginAs(t.server, t.prisma, Role.CEO);
    performer = await loginAs(t.server, t.prisma, Role.PERFORMER);
  });

  afterAll(async () => {
    await t.close();
  });

  const get = (path: string, session = performer) =>
    request(t.server).get(`${API}/references/${path}`).set(session.auth);

  const post = (path: string, body: object = {}, session = ops) =>
    request(t.server)
      .post(`${API}/references/${path}`)
      .set(session.auth)
      .send(body);

  const patch = (path: string, body: object, session = ops) =>
    request(t.server)
      .patch(`${API}/references/${path}`)
      .set(session.auth)
      .send(body);

  const auditOf = async (entityType: string, entityId: string) =>
    (
      await t.prisma.auditLog.findMany({
        where: { entityType, entityId },
        orderBy: { id: 'asc' },
      })
    ).map(({ action, actorUserId, changes }) => ({
      action,
      actorUserId,
      changes,
    }));

  describe.each([
    ['work-units', 'WorkUnit', 'POST', 11],
    ['project-roles', 'ProjectRole', 'SMM', 9],
    ['deal-loss-reasons', 'DealLossReason', 'OTHER', 7],
    ['prolongation-refusal-reasons', 'ProlongationRefusalReason', 'OTHER', 7],
  ])('%s', (resource, entity, knownCode, total) => {
    it('начальные значения есть сразу после миграций, по порядку', async () => {
      const { items, meta } = dataOf<PageOf<Reference>>(
        await get(resource).expect(200),
      );

      expect(meta).toEqual({ total, page: 1, limit: 20 });
      expect(items.map(({ code }) => code)).toContain(knownCode);
      const order = items.map(({ sortOrder }) => sortOrder);
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(Object.keys(items[0] ?? {}).sort()).toEqual([
        'code',
        'id',
        'isActive',
        'name',
        ...(entity === 'WorkUnit' ? ['quantityPrecision', 'quantityType'] : []),
        'sortOrder',
        ...(entity === 'WorkUnit' ? ['tracksDuration'] : []),
      ]);
    });

    it('добавить, переименовать, убрать в архив и вернуть; всё видно в журнале', async () => {
      const created = dataOf<Reference>(
        await post(resource, {
          code: 'TEST_VALUE',
          name: '  Тестовое значение ',
          sortOrder: 500,
        }).expect(201),
      );
      expect(created).toMatchObject({
        code: 'TEST_VALUE',
        name: 'Тестовое значение',
        isActive: true,
      });
      const path = `${resource}/${created.id}`;

      await patch(path, { name: 'Новое имя' }).expect(200);
      // Без изменений записи в журнале нет
      await patch(path, { name: 'Новое имя' }).expect(200);
      await post(`${path}/archive`).expect(200);

      const codes = async (query: string) =>
        dataOf<PageOf<Reference>>(
          await get(`${resource}?limit=100${query}`).expect(200),
        ).items.map(({ code }) => code);
      expect(await codes('')).not.toContain('TEST_VALUE');
      expect(await codes('&status=archived')).toEqual(['TEST_VALUE']);
      expect(await codes('&status=all')).toContain('TEST_VALUE');

      await post(`${path}/restore`).expect(200);
      expect(dataOf<Reference>(await get(path).expect(200))).toEqual({
        ...created,
        name: 'Новое имя',
      });
      const author = { actorUserId: ops.user.id };
      expect(await auditOf(entity, created.id)).toEqual([
        expect.objectContaining({ action: 'CREATE', ...author }),
        {
          action: 'UPDATE',
          changes: { name: { from: 'Тестовое значение', to: 'Новое имя' } },
          ...author,
        },
        {
          action: 'UPDATE',
          changes: { isActive: { from: true, to: false } },
          ...author,
        },
        {
          action: 'UPDATE',
          changes: { isActive: { from: false, to: true } },
          ...author,
        },
      ]);
    });

    it('код и название не повторяются', async () => {
      const duplicate = await post(resource, {
        code: knownCode,
        name: 'Другое название',
      }).expect(409);

      expect(errorOf(duplicate).code).toBe('UNIQUE_VIOLATION');
    });

    it('менять может только опер. директор', async () => {
      for (const session of [ceo, performer]) {
        await post(resource, { code: 'X1', name: 'X' }, session).expect(403);
        await patch(`${resource}/${ANY_ID}`, { name: 'X' }, session).expect(
          403,
        );
      }
    });

    it('неизвестная запись — 404', async () => {
      await get(`${resource}/${ANY_ID}`).expect(404);
      await patch(`${resource}/${ANY_ID}`, { name: 'X' }).expect(404);
      await post(`${resource}/${ANY_ID}/archive`).expect(404);
    });
  });

  describe('проверка полей простого справочника', () => {
    it.each<[string, object]>([
      ['код не латиницей', { code: 'ПОСТ', name: 'X' }],
      ['код строчными', { code: 'post', name: 'X' }],
      ['код с цифры', { code: '1POST', name: 'X' }],
      ['длинный код', { code: 'A'.repeat(51), name: 'X' }],
      ['пустое название', { code: 'VALID', name: '   ' }],
      ['длинное название', { code: 'VALID', name: 'я'.repeat(101) }],
      ['название не строка', { code: 'VALID', name: 5 }],
      ['порядок null', { code: 'VALID', name: 'X', sortOrder: null }],
      ['порядок дробный', { code: 'VALID', name: 'X', sortOrder: 1.5 }],
      ['лишнее поле', { code: 'VALID', name: 'X', isActive: false }],
      [
        'точность вне диапазона',
        { code: 'VALID', name: 'X', quantityPrecision: 4 },
      ],
      ['точность null', { code: 'VALID', name: 'X', quantityPrecision: null }],
    ])('создание: %s — 400', async (_name, body) => {
      const response = await post('work-units', body).expect(400);

      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
    });

    it.each<[string, object]>([
      ['код', { code: 'NEW_CODE' }],
      ['название null', { name: null }],
      ['порядок null', { sortOrder: null }],
      ['архив', { isActive: false }],
    ])('изменение: %s — 400', async (_name, body) => {
      await patch(`work-units/${ANY_ID}`, body).expect(400);
    });

    it.each(['page=0', 'limit=0', 'limit=101', 'page=x', 'status=deleted'])(
      'список: %s — 400',
      async (query) => {
        await get(`work-units?${query}`).expect(400);
      },
    );
  });

  it('новая запись без указанного порядка встаёт в конец списка', async () => {
    const { id } = dataOf<Reference>(
      await post('work-units', { code: 'LAST', name: 'Абзац' }).expect(201),
    );

    const { items } = dataOf<PageOf<Reference>>(
      await get('work-units?limit=100').expect(200),
    );
    expect(items.at(-1)?.id).toBe(id);
    await post(`work-units/${id}/archive`).expect(200);
  });

  it('страницы не пересекаются, total считает все записи', async () => {
    const page = async (number: number) =>
      dataOf<PageOf<Reference>>(
        await get(`project-roles?status=all&limit=3&page=${number}`).expect(
          200,
        ),
      );

    const first = await page(1);
    const count = Math.ceil(first.meta.total / 3);
    const pages = [first];
    for (let number = 2; number <= count + 1; number++)
      pages.push(await page(number));

    const codes = pages.flatMap(({ items }) => items.map(({ code }) => code));
    expect(codes).toHaveLength(pages[0]?.meta.total ?? 0);
    expect(new Set(codes).size).toBe(codes.length);
    expect(pages.at(-1)?.items).toEqual([]);
  });

  it('поиск — по названию и коду, без учёта регистра', async () => {
    const found = async (q: string) =>
      dataOf<PageOf<Reference>>(
        await get(`work-units?q=${encodeURIComponent(q)}`).expect(200),
      ).items.map(({ code }) => code);

    expect(await found('съёмочный')).toEqual(['SHOOTING_DAY']);
    expect(await found('shooting')).toEqual(['SHOOTING_DAY']);
    expect(await found('нет такого')).toEqual([]);
  });

  it('роль в проекте, на которую опираются правила, нельзя архивировать, но можно переименовать', async () => {
    const { items } = dataOf<PageOf<Reference>>(
      await get('project-roles?q=VIDEOGRAPHER').expect(200),
    );
    const path = `project-roles/${items[0]?.id ?? ''}`;

    const response = await post(`${path}/archive`).expect(422);
    expect(errorOf(response).code).toBe('SYSTEM_REFERENCE_PROTECTED');
    await patch(path, { name: 'Оператор' }).expect(200);

    expect(dataOf<Reference>(await get(path).expect(200))).toMatchObject({
      code: 'VIDEOGRAPHER',
      name: 'Оператор',
      isActive: true,
    });
  });

  it('GET /references/enums отдаёт русские подписи', async () => {
    const response = await get('enums').expect(200);

    expect(dataOf<Record<string, unknown>>(response)).toMatchObject({
      employeeCategory: [
        { code: 'STAFF', labelRu: 'Штатный' },
        { code: 'FREELANCER', labelRu: 'Фрилансер' },
      ],
    });
  });
});
