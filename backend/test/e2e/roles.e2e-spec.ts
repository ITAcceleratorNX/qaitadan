import { SYSTEM_ONLY_PERMISSIONS } from '../../src/access/policy/access-catalog';
import { type TestApp, createTestApp } from '../support/app';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';
import {
  CLIENTS_READ,
  CLIENTS_WRITE,
  REASON,
  type RoleView,
  createRole,
  draftBody,
  roleBody,
  roleIdOf,
} from '../support/role-settings';
import { ARCHIVED_ROLES, Role } from '../support/roles';

interface CatalogView {
  resources: { code: string; levels: { permissions: string[] }[] }[];
  scopes: { code: string; name: string }[];
}

interface DiffView {
  level: { from: string | null; to: string };
  holders: number;
  grants: { added: unknown[]; changed: unknown[]; removed: unknown[] };
  problems: { code: string; message: string }[];
}

/**
 * Настройка ролей в CRM (ADR-26, §9 плана ролей): доступ, каталог, создание и проверки.
 * Изменение и архив — roles-changes.e2e-spec.ts, гонки — roles-concurrency.e2e-spec.ts.
 */
describe('Роли (e2e)', () => {
  let t: TestApp;
  let ceo: ApiClient;
  let ops: ApiClient;
  let admin: ApiClient;

  beforeAll(async () => {
    t = await createTestApp();
    const as = async (role: Role) =>
      clientFor(t.server, await loginAs(t.server, t.prisma, role));
    ceo = await as(Role.CEO);
    ops = await as(Role.OPERATIONS_DIRECTOR);
    admin = await as(Role.ADMIN);
  });

  afterAll(async () => {
    await t.close();
  });

  const roleEvents = (entityId: string) =>
    t.prisma.auditLog.findMany({
      where: { entityType: 'Role', entityId },
      orderBy: { id: 'asc' },
    });

  describe('кто смотрит и кто настраивает (решение ПМ №34)', () => {
    it('администратор видит роли и каталог, но не меняет их', async () => {
      const [first] = dataOf<RoleView[]>(await admin.get('/roles').expect(200));
      await admin.get('/access-catalog').expect(200);
      await admin.get(`/roles/${first?.id}`).expect(200);

      const denied = await admin.post('/roles', roleBody()).expect(403);

      expect(errorOf(denied).code).toBe('FORBIDDEN');
    });

    it('CEO и опер. директор создают роли', async () => {
      await createRole(ceo);
      await createRole(ops);
    });

    it.each([Role.TEAM_LEAD, Role.FINANCIER])(
      '%s роли не видит',
      async (role) => {
        const api = clientFor(
          t.server,
          await loginAs(t.server, t.prisma, role),
        );

        await api.get('/roles').expect(403);
        await api.get('/access-catalog').expect(403);
      },
    );
  });

  it('каталог не предлагает системных прав: учётные записи, роли, направления, ПДн', async () => {
    const catalog = dataOf<CatalogView>(
      await ceo.get('/access-catalog').expect(200),
    );
    const offered = catalog.resources.flatMap(({ levels }) =>
      levels.flatMap(({ permissions }) => permissions),
    );

    expect(
      offered.filter((p) => SYSTEM_ONLY_PERMISSIONS.some((s) => s === p)),
    ).toEqual([]);
    expect(catalog.scopes.map(({ code }) => code)).toContain('RESPONSIBLE');
  });

  it('список: системные, по умолчанию и архивные роли, уровень и держатели', async () => {
    const roles = dataOf<RoleView[]>(await ceo.get('/roles').expect(200));
    const byName = new Map(roles.map((role) => [role.name, role]));
    const ceoRole = roles.find(({ level }) => level === 'SERVER');

    expect(roles.filter(({ level }) => level === 'SERVER')).toHaveLength(3);
    expect(ceoRole?.holders).toBeGreaterThan(0);
    expect(
      roles
        .filter(({ isActive }) => !isActive)
        .map(({ id }) => id)
        .sort(),
    ).toEqual(
      (
        await Promise.all(ARCHIVED_ROLES.map((code) => roleIdOf(t, code)))
      ).sort(),
    );
    expect(byName.size).toBe(roles.length);
  });

  it('создание: права, уровень по чувствительности, журнал с основанием', async () => {
    const created = await createRole(ceo, { grants: [CLIENTS_WRITE] });

    expect(created).toMatchObject({
      isActive: true,
      level: 'MANAGEMENT',
      holders: 0,
      grants: [CLIENTS_WRITE],
    });
    expect(created.permissions).toEqual(
      expect.arrayContaining([{ permission: 'client.write', scope: 'ALL' }]),
    );
    const [event] = await roleEvents(created.id);
    expect(event).toMatchObject({ action: 'CREATE', reason: REASON });
    expect(event?.changes).toMatchObject({
      grants: { from: null, to: [CLIENTS_WRITE] },
    });
  });

  it.each<[string, object, number, string]>([
    [
      'неизвестный ресурс',
      { grants: [{ resource: 'salaries', level: 'READ', scope: 'ALL' }] },
      422,
      'ROLE_RESOURCE_UNKNOWN',
    ],
    [
      'область, которой у уровня нет',
      { grants: [{ ...CLIENTS_READ, scope: 'SELF' }] },
      422,
      'ROLE_SCOPE_NOT_ALLOWED',
    ],
    [
      'не хватает нужного права',
      { grants: [{ resource: 'employees', level: 'WRITE', scope: 'ALL' }] },
      422,
      'ROLE_REQUIRES_RESOURCE',
    ],
    [
      'FIXED без направлений',
      { directionMode: 'FIXED' },
      422,
      'ROLE_DIRECTIONS_INVALID',
    ],
    ['без основания', { reason: '  ' }, 400, 'VALIDATION_FAILED'],
    [
      'ресурс дважды в одной области',
      { grants: [CLIENTS_READ, CLIENTS_WRITE] },
      400,
      'VALIDATION_FAILED',
    ],
  ])('%s — %i %s, ничего не сохранено', async (_name, body, status, code) => {
    const before = await t.prisma.role.count();
    const draft = roleBody(body);

    const response = await ceo.post('/roles', draft).expect(status);

    expect(errorOf(response).code).toBe(code);
    expect(await t.prisma.role.count()).toBe(before);
  });

  it('предпросмотр показывает те же запреты, что сохранение, и ничего не пишет', async () => {
    const draft = draftBody({
      grants: [{ resource: 'employees', level: 'WRITE', scope: 'ALL' }],
    });
    const before = await t.prisma.role.count();

    const diff = dataOf<DiffView>(
      await ceo.post('/roles/preview', draft).expect(200),
    );

    expect(diff.level).toEqual({ from: null, to: 'MANAGEMENT' });
    expect(diff.problems.map(({ code }) => code)).toEqual([
      'ROLE_REQUIRES_RESOURCE',
      'ROLE_REQUIRES_RESOURCE',
      'ROLE_REQUIRES_RESOURCE',
    ]);
    expect(diff.problems[0]?.message).toMatch(/нужно ещё одно право/);
    expect(await t.prisma.role.count()).toBe(before);
  });

  it('название занято без учёта регистра — 409 ROLE_NAME_TAKEN', async () => {
    const existing = await createRole(ceo);

    const response = await ceo
      .post('/roles', roleBody({ name: existing.name.toUpperCase() }))
      .expect(409);

    expect(errorOf(response).code).toBe('ROLE_NAME_TAKEN');
  });

  it('направления FIXED: только действующие направления', async () => {
    const fixed = (id: string) =>
      roleBody({ directionMode: 'FIXED', directionIds: [id] });
    const { ADWAVE, QAITADAN } = t.directions;
    await t.prisma.direction.update({
      where: { id: ADWAVE },
      data: { isActive: false },
    });

    const refused = await ceo.post('/roles', fixed(ADWAVE)).expect(422);
    await t.prisma.direction.update({
      where: { id: ADWAVE },
      data: { isActive: true },
    });
    const created = dataOf<RoleView>(
      await ceo.post('/roles', fixed(QAITADAN)).expect(201),
    );

    expect(errorOf(refused).code).toBe('DIRECTION_NOT_AVAILABLE');
    expect(created.directionIds).toEqual([QAITADAN]);
  });
});
