import { Role } from '@prisma/client';
import {
  type RoleAssignment,
  assertDirectionsFit,
  needsDirections,
} from './role-assignment';

describe('Направления при выдаче роли (§19.1 №28)', () => {
  it('нужны РОП, тимлиду, маркетологу и исполнителю, остальным нет', () => {
    expect(Object.values(Role).filter(needsDirections).sort()).toEqual([
      'OPERATIONS_MARKETER',
      'PERFORMER',
      'SALES_HEAD',
      'TEAM_LEAD',
    ]);
  });

  it.each<[RoleAssignment[], string | null]>([
    [[], null],
    [[{ role: 'TEAM_LEAD', directionIds: ['a'] }], null],
    [[{ role: 'CEO', directionIds: null }], null],
    [[{ role: 'CEO', directionIds: [] }], null],
    [[{ role: 'TEAM_LEAD', directionIds: null }], 'ROLE_DIRECTIONS_REQUIRED'],
    [[{ role: 'TEAM_LEAD', directionIds: [] }], 'ROLE_DIRECTIONS_REQUIRED'],
    [
      [{ role: 'FINANCIER', directionIds: ['a'] }],
      'ROLE_DIRECTIONS_NOT_ALLOWED',
    ],
    [
      [
        { role: 'TEAM_LEAD', directionIds: ['a'] },
        { role: 'PERFORMER', directionIds: [] },
      ],
      'ROLE_DIRECTIONS_REQUIRED',
    ],
  ])('%j → %s', (assignments, code) => {
    const check = () => {
      assertDirectionsFit(assignments);
    };

    if (code) expect(check).toThrow(code);
    else expect(check).not.toThrow();
  });
});
