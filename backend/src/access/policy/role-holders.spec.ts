import { Role } from '@prisma/client';
import { P } from './permissions';
import { rolesGrantingWhere } from './role-holders';

describe('rolesGrantingWhere: выбор людей по праву, а не по коду роли', () => {
  it('ответственный за сделку — роль с deal.write в направлении сделки', () => {
    expect(rolesGrantingWhere(P.DEAL_WRITE, 'adwave')).toEqual({
      OR: [
        {
          role: { in: [Role.SALES_HEAD] },
          directions: { some: { directionId: 'adwave' } },
        },
      ],
    });
  });

  it('у записи без направления подходит роль с любым направлением', () => {
    expect(rolesGrantingWhere(P.DEAL_WRITE, null)).toEqual({
      OR: [{ role: { in: [Role.SALES_HEAD] }, directions: { some: {} } }],
    });
  });

  it('роли без направлений действуют во всех, роли с направлениями — в своих', () => {
    expect(rolesGrantingWhere(P.TASK_CREATE, 'qaitadan')).toEqual({
      OR: [
        { role: { in: [Role.OPERATIONS_DIRECTOR, Role.CEO] } },
        {
          role: {
            in: [Role.TEAM_LEAD, Role.OPERATIONS_MARKETER, Role.PERFORMER],
          },
          directions: { some: { directionId: 'qaitadan' } },
        },
      ],
    });
  });
});
