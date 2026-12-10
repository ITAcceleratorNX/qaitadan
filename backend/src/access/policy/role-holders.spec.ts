import { P } from './permissions';
import { rolesGrantingWhere } from './role-holders';

const DEAL_WRITE_ROWS = {
  some: {
    OR: [
      {
        resource: 'deals',
        level: 'WRITE',
        scope: { in: ['ALL', 'RESPONSIBLE'] },
      },
    ],
  },
};

describe('rolesGrantingWhere: выбор людей по праву, а не по коду роли', () => {
  it('ответственный за сделку — роль с deal.write в направлении сделки', () => {
    expect(rolesGrantingWhere(P.DEAL_WRITE, 'adwave')).toEqual({
      OR: [
        {
          role: {
            isSystem: false,
            directionMode: 'ALL',
            grants: DEAL_WRITE_ROWS,
          },
        },
        {
          role: {
            isSystem: false,
            directionMode: 'FIXED',
            grants: DEAL_WRITE_ROWS,
            directions: { some: { directionId: 'adwave' } },
          },
        },
        {
          role: {
            isSystem: false,
            directionMode: 'ON_ASSIGNMENT',
            grants: DEAL_WRITE_ROWS,
          },
          directions: { some: { directionId: 'adwave' } },
        },
      ],
    });
  });

  it('у записи без направления подходит роль с любым направлением', () => {
    const where = rolesGrantingWhere(P.DEAL_WRITE, null);

    expect(where.OR?.[1]).toMatchObject({
      role: { directions: { some: {} } },
    });
    expect(where.OR?.[2]).toMatchObject({ directions: { some: {} } });
  });

  it('системные роли — по правам из кода', () => {
    expect(rolesGrantingWhere(P.TASK_CREATE, 'qaitadan').OR?.[0]).toEqual({
      role: { isSystem: true, code: { in: ['CEO', 'OPERATIONS_DIRECTOR'] } },
    });
    expect(rolesGrantingWhere(P.USERS_MANAGE, null)).toEqual({
      OR: [
        {
          role: {
            isSystem: true,
            code: { in: ['ADMIN', 'CEO', 'OPERATIONS_DIRECTOR'] },
          },
        },
      ],
    });
  });

  it('фильтр областей: «во всех проектах» не включает «где назначен»', () => {
    const where = rolesGrantingWhere(P.STRATEGY_SESSION_WRITE, 'qaitadan', [
      'ALL',
    ]);
    expect(where.OR?.[0]).toEqual({
      role: { isSystem: true, code: { in: ['CEO'] } },
    });
    const grants = JSON.stringify(where);
    expect(grants).toContain('"scope":{"in":["ALL"]}');
    expect(grants).not.toContain('ASSIGNED');
  });

  it('личные области (участник, своё) действуют без направлений', () => {
    const where = rolesGrantingWhere(P.TASK_EXECUTE, 'qaitadan');

    expect(where.OR?.[1]).toEqual({
      role: {
        isSystem: false,
        grants: {
          some: {
            OR: [
              {
                resource: 'tasks',
                level: 'WORK',
                scope: { in: ['PARTICIPANT'] },
              },
            ],
          },
        },
      },
    });
    expect(where.OR).toHaveLength(2);
  });
});
