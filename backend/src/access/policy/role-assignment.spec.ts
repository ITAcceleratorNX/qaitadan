import { definitionOf, heldOf } from '../../../test/support/access';
import { type Role } from '../../../test/support/roles';
import {
  type HeldRole,
  assertDirectionsFit,
  toAssignment,
} from './role-assignment';

describe('Направления при выдаче роли (§3.4 плана ролей)', () => {
  it.each<[[Role, string[]][], string | null]>([
    [[], null],
    [[['TEAM_LEAD', ['a']]], null],
    [[['CEO', []]], null],
    [[['TEAM_LEAD', []]], 'ROLE_DIRECTIONS_REQUIRED'],
    [[['FINANCIER', ['a']]], 'ROLE_DIRECTIONS_NOT_ALLOWED'],
    [
      [
        ['TEAM_LEAD', ['a']],
        ['PERFORMER', []],
      ],
      'ROLE_DIRECTIONS_REQUIRED',
    ],
  ])('%j → %s', (roles, code) => {
    const held: HeldRole[] = roles.map(([role, ids]) => heldOf(role, ids));
    const check = () => {
      assertDirectionsFit(held);
    };

    if (code) expect(check).toThrow(code);
    else expect(check).not.toThrow();
  });

  it('у роли с направлениями FIXED их не выбирают при выдаче', () => {
    const fixed = {
      role: { ...definitionOf('FINANCIER'), directionMode: 'FIXED' as const },
      directionIds: ['a'],
    };

    expect(() => {
      assertDirectionsFit([fixed]);
    }).toThrow('ROLE_DIRECTIONS_NOT_ALLOWED');
  });
});

describe('toAssignment: где действуют права выданной роли', () => {
  it.each<[string, HeldRole, readonly string[] | null]>([
    ['во всех направлениях', heldOf('FINANCIER'), null],
    ['в выбранных при выдаче', heldOf('TEAM_LEAD', ['a', 'b']), ['a', 'b']],
    [
      'в направлениях самой роли',
      {
        role: {
          ...definitionOf('FINANCIER'),
          directionMode: 'FIXED',
          directionIds: ['c'],
        },
        // Строк выдачи у такой роли нет, а если бы были — не учитываются
        directionIds: ['a'],
      },
      ['c'],
    ],
    ['ни в одном, если не выбрали', heldOf('TEAM_LEAD'), []],
  ])('%s', (_name, held, expected) => {
    expect(toAssignment(held).directionIds).toEqual(expected);
  });

  it('системная роль получает права из кода, а не из строк role_grants', () => {
    const ceo = {
      ...definitionOf('CEO'),
      grants: [{ resource: 'deals', level: 'WRITE', scope: 'ALL' as const }],
    };
    const { grants, roleId, roleName } = toAssignment({
      role: ceo,
      directionIds: [],
    });

    expect({ roleId, roleName }).toEqual({ roleId: 'CEO', roleName: 'CEO' });
    expect(grants).toContainEqual({
      permission: 'contract.approve',
      scope: 'ALL',
    });
    expect(grants).not.toContainEqual({
      permission: 'deal.write',
      scope: 'ALL',
    });
  });

  it('роль без кода с флагом системной прав не даёт', () => {
    const unknown = { ...definitionOf('CEO'), code: null };

    expect(toAssignment({ role: unknown, directionIds: [] }).grants).toEqual(
      [],
    );
  });
});
