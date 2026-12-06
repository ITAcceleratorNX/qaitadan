import { Role } from '../support/roles';
import request from 'supertest';
import { putRoles } from '../support/accounts';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import {
  API,
  type AuthSession,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface Direction {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  prolongationOwnerRole: { id: string; code: string };
}

interface Level {
  id: string;
  level: number;
  name: string;
  criteria: string | null;
  coefficient: string | null;
}

const ANY_ID = '00000000-0000-4000-8000-000000000000';

describe('Направления и шкала сложности (e2e)', () => {
  let t: TestApp;
  let ops: AuthSession;
  let ceo: AuthSession;
  let teamLeadRoleId: string;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
    ceo = await loginAs(t.server, t.prisma, Role.CEO);
    ({ id: teamLeadRoleId } = await t.prisma.projectRole.findUniqueOrThrow({
      where: { code: 'TEAM_LEAD' },
    }));
  });

  afterAll(async () => {
    await t.close();
  });

  const get = (path: string, session = ops) =>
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

  const levelsOf = async (directionId: string) =>
    dataOf<{ items: Level[] }>(
      await get(`directions/${directionId}/complexity-levels`).expect(200),
    ).items;

  const newDirection = (overrides: object = {}) => ({
    code: 'PRODUCTION',
    name: 'Продакшн',
    color: '#7C3AED',
    contractNumberPrefix: 'PRD',
    requiresStrategySession: false,
    teamAssignmentMode: 'TEAM_LEADS',
    prolongationOwnerRoleId: teamLeadRoleId,
    ...overrides,
  });

  describe('направления', () => {
    it('Qaitadan и Adwave созданы миграцией, их правила — данные', async () => {
      const { items } = dataOf<{ items: Direction[] }>(
        await get('directions').expect(200),
      );

      expect(items).toMatchObject([
        {
          code: 'QAITADAN',
          requiresStrategySession: true,
          teamAssignmentMode: 'OPERATIONS_DIRECTOR',
          prolongationOwnerRole: { code: 'OPERATIONS_MARKETER' },
          prolongationLeadDays: 5,
        },
        {
          code: 'ADWAVE',
          requiresStrategySession: false,
          teamAssignmentMode: 'TEAM_LEADS',
          prolongationOwnerRole: { code: 'TEAM_LEAD' },
          prolongationLeadDays: 5,
        },
      ]);
    });

    it('третье направление работает без изменения кода: шкала и роль с ним', async () => {
      const admin = await loginAs(t.server, t.prisma, Role.ADMIN);
      const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);

      const direction = dataOf<Direction>(
        await post('directions', newDirection(), ceo).expect(201),
      );

      const levels = await levelsOf(direction.id);
      expect(levels.map(({ level, name }) => [level, name])).toEqual(
        (await levelsOf(t.directions.ADWAVE)).map(({ level, name }) => [
          level,
          name,
        ]),
      );
      expect(levels).toHaveLength(5);

      // Новое направление никому не открыто, пока его не добавят роли
      const grantDirections = async () => {
        const me = await request(t.server)
          .get(`${API}/auth/me`)
          .set(lead.auth)
          .expect(200);
        return dataOf<{
          grants: { permission: string; directionIds: string[] }[];
        }>(me).grants.find(({ permission }) => permission === 'workload.read')
          ?.directionIds;
      };
      expect(await grantDirections()).not.toContain(direction.id);
      await request(t.server)
        .put(`${API}/users/${lead.user.id}/roles`)
        .set(admin.auth)
        .send({
          roles: [{ roleId: t.roles.TEAM_LEAD, directionIds: [direction.id] }],
        })
        .expect(200);
      expect(await grantDirections()).toEqual([direction.id]);

      const [entry] = await t.prisma.auditLog.findMany({
        where: { entityType: 'Direction', entityId: direction.id },
      });
      expect(entry).toMatchObject({
        action: 'CREATE',
        actorUserId: ceo.user.id,
      });
    });

    it('правила меняют CEO и опер. директор, код остаётся', async () => {
      const path = `directions/${t.directions.QAITADAN}`;

      await patch(path, { prolongationLeadDays: 10 }, ceo).expect(200);
      await patch(path, { prolongationLeadDays: 5, name: 'Qaitadan' }).expect(
        200,
      );
      await patch(path, { code: 'OTHER' }).expect(400);

      expect(await auditChanges(t, 'Direction', t.directions.QAITADAN)).toEqual(
        [
          { prolongationLeadDays: { from: 5, to: 10 } },
          { prolongationLeadDays: { from: 10, to: 5 } },
        ],
      );
    });

    it.each<[string, object, number, string]>([
      ['цвет', { color: 'red' }, 400, 'VALIDATION_FAILED'],
      ['цвет строчными', { color: '#7c3aed' }, 400, 'VALIDATION_FAILED'],
      [
        'префикс кириллицей',
        { contractNumberPrefix: 'ПРД' },
        400,
        'VALIDATION_FAILED',
      ],
      ['срок 0 дней', { prolongationLeadDays: 0 }, 400, 'VALIDATION_FAILED'],
      ['срок null', { prolongationLeadDays: null }, 400, 'VALIDATION_FAILED'],
      [
        'неизвестный способ назначения',
        { teamAssignmentMode: 'NOBODY' },
        400,
        'VALIDATION_FAILED',
      ],
      [
        'стратсессия строкой',
        { requiresStrategySession: 'false' },
        400,
        'VALIDATION_FAILED',
      ],
      [
        'несуществующая роль',
        { prolongationOwnerRoleId: ANY_ID },
        422,
        'PROJECT_ROLE_NOT_AVAILABLE',
      ],
      [
        'занятый префикс',
        { contractNumberPrefix: 'ADW' },
        409,
        'UNIQUE_VIOLATION',
      ],
      ['занятый код', { code: 'ADWAVE' }, 409, 'UNIQUE_VIOLATION'],
    ])(
      'не создаётся, если неверно поле: %s',
      async (_name, overrides, status, code) => {
        const before = await t.prisma.direction.count();

        const response = await post(
          'directions',
          newDirection({
            code: 'BROKEN',
            name: 'Ошибка',
            contractNumberPrefix: 'BRK',
            ...overrides,
          }),
        ).expect(status);

        expect(errorOf(response).code).toBe(code);
        expect(await t.prisma.direction.count()).toBe(before);
      },
    );

    it('архив: направление пропадает из списка, выданные права остаются', async () => {
      const path = `directions/${t.directions.ADWAVE}`;
      const codes = async (query = '') =>
        dataOf<{ items: Direction[] }>(
          await get(`directions${query}`).expect(200),
        ).items.map(({ code }) => code);

      await post(`${path}/archive`, {}, ceo).expect(200);
      expect(await codes()).not.toContain('ADWAVE');
      expect(await codes('?status=all')).toContain('ADWAVE');
      const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
      const me = await request(t.server)
        .get(`${API}/auth/me`)
        .set(lead.auth)
        .expect(200);
      expect(JSON.stringify(me.body)).toContain(t.directions.ADWAVE);

      await post(`${path}/restore`, {}, ceo).expect(200);
      expect(await codes()).toContain('ADWAVE');
    });

    it('остальные роли направления не меняют', async () => {
      for (const role of [Role.ADMIN, Role.TEAM_LEAD, Role.FINANCIER]) {
        const session = await loginAs(t.server, t.prisma, role);

        await get('directions', session).expect(200);
        await post('directions', newDirection(), session).expect(403);
        await patch(
          `directions/${t.directions.ADWAVE}`,
          { name: 'X' },
          session,
        ).expect(403);
      }
    });

    it('нельзя удалить направление, с которым выдана роль: внешний ключ не даёт', async () => {
      const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);
      const held = t.prisma.userRoleDirection.count({
        where: { userId: lead.user.id },
      });

      await expect(
        t.prisma.direction.delete({ where: { id: t.directions.ADWAVE } }),
      ).rejects.toMatchObject({ code: 'P2003' });
      expect(await held).toBeGreaterThan(0);
    });
  });

  it('снятая роль забирает с собой и направления', async () => {
    const admin = await loginAs(t.server, t.prisma, Role.ADMIN);
    const lead = await loginAs(t.server, t.prisma, Role.TEAM_LEAD);

    await putRoles(t, lead.user.id, [Role.PERFORMER], admin).expect(200);

    const rows = await t.prisma.userRoleDirection.findMany({
      where: { userId: lead.user.id },
      select: { userRole: { select: { role: { select: { code: true } } } } },
    });
    expect(new Set(rows.map(({ userRole }) => userRole.role.code))).toEqual(
      new Set([Role.PERFORMER]),
    );
  });

  describe('шкала сложности', () => {
    it('опер. директор меняет уровень одного направления, другое не затронуто', async () => {
      const [level] = await levelsOf(t.directions.QAITADAN);
      const other = await levelsOf(t.directions.ADWAVE);
      const path = `complexity-levels/${level?.id ?? ''}`;

      const changed = await patch(path, {
        name: ' Лёгкий ',
        criteria: 'Одна площадка',
        coefficient: '1.2500',
      }).expect(200);
      expect(dataOf<Level>(changed)).toMatchObject({
        level: 1,
        name: 'Лёгкий',
        criteria: 'Одна площадка',
        coefficient: '1.25',
      });
      const cleared = await patch(path, {
        criteria: '  ',
        coefficient: null,
      }).expect(200);
      expect(dataOf<Level>(cleared)).toMatchObject({
        name: 'Лёгкий',
        criteria: null,
        coefficient: null,
      });

      expect(await levelsOf(t.directions.ADWAVE)).toEqual(other);
      expect(
        await auditChanges(t, 'ProjectComplexityLevel', level?.id ?? ''),
      ).toHaveLength(2);
    });

    it.each<[string, object]>([
      ['номер уровня', { level: 6 }],
      ['коэффициент 0', { coefficient: '0' }],
      ['коэффициент числом', { coefficient: 1.5 }],
      ['название null', { name: null }],
    ])('нельзя изменить так: %s', async (_name, body) => {
      const [level] = await levelsOf(t.directions.QAITADAN);

      await patch(`complexity-levels/${level?.id ?? ''}`, body).expect(400);
    });

    it('CEO шкалу не меняет, неизвестные записи — 404', async () => {
      await patch(`complexity-levels/${ANY_ID}`, { name: 'X' }, ceo).expect(
        403,
      );
      await patch(`complexity-levels/${ANY_ID}`, { name: 'X' }).expect(404);
      await get(`directions/${ANY_ID}/complexity-levels`).expect(404);
    });
  });
});
