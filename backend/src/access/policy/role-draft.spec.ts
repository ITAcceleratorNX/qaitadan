import { DomainError } from '../../platform/errors/domain-error';
import type { ResourceGrant } from './access-catalog';
import type { RoleDefinition } from './role-definition';
import { type RoleDraft, assertRoleValid, diffRole } from './role-draft';

const CLIENTS_READ: ResourceGrant = {
  resource: 'clients',
  level: 'READ',
  scope: 'RESPONSIBLE',
};
/** Чувствительный уровень: роль с ним — MANAGEMENT. */
const CLIENTS_WRITE: ResourceGrant = { ...CLIENTS_READ, level: 'WRITE' };
const TEAM: ResourceGrant = { resource: 'team', level: 'READ', scope: 'ALL' };

const draft = (overrides: Partial<RoleDraft> = {}): RoleDraft => ({
  name: 'Аккаунт-менеджер',
  description: 'Ведёт клиентов',
  directionMode: 'ALL',
  directionIds: [],
  grants: [CLIENTS_READ],
  ...overrides,
});

const saved = (overrides: Partial<RoleDraft> = {}): RoleDefinition => ({
  ...draft(overrides),
  id: 'role-1',
  code: null,
  isSystem: false,
  isActive: true,
});

const codes = (diff: ReturnType<typeof diffRole>) =>
  diff.problems.map(({ code }) => code);

describe('diffRole: что изменится при сохранении роли (§5.4 плана ролей)', () => {
  it('новая роль: права добавляются, уровень считается по ним', () => {
    const diff = diffRole(null, draft({ grants: [CLIENTS_WRITE, TEAM] }), 0);

    expect(diff.level).toEqual({ from: null, to: 'MANAGEMENT' });
    expect(diff.grants).toEqual({
      added: [CLIENTS_WRITE, TEAM],
      changed: [],
      removed: [],
    });
    expect(diff.directionMode).toEqual({ from: null, to: 'ALL' });
    expect(diff.problems).toEqual([]);
  });

  it('пустая роль допустима: войти можно, увидеть — только главную (§5.8)', () => {
    const diff = diffRole(null, draft({ grants: [] }), 0);

    expect(diff.level.to).toBe('STANDARD');
    expect(diff.problems).toEqual([]);
  });

  it('изменение: права по ресурсу и области — добавлены, изменены, сняты', () => {
    const before = saved({ grants: [CLIENTS_READ, TEAM] });
    const team = { ...TEAM, scope: 'TEAM' } as const;

    const diff = diffRole(before, draft({ grants: [CLIENTS_WRITE, team] }), 0);

    expect(diff.grants).toEqual({
      added: [team],
      changed: [
        {
          resource: 'clients',
          scope: 'RESPONSIBLE',
          from: 'READ',
          to: 'WRITE',
        },
      ],
      removed: [TEAM],
    });
    expect(diff.level).toEqual({ from: 'STANDARD', to: 'MANAGEMENT' });
  });

  it('направления роли FIXED: добавлены и сняты', () => {
    const before = saved({ directionMode: 'FIXED', directionIds: ['a', 'b'] });

    const diff = diffRole(
      before,
      draft({ directionMode: 'FIXED', directionIds: ['b', 'c'] }),
      3,
    );

    expect(diff.directions).toEqual({ added: ['c'], removed: ['a'] });
    expect(diff.holders).toBe(3);
    expect(diff.problems).toEqual([]);
  });

  it.each<[string, ResourceGrant, string]>([
    [
      'неизвестный ресурс',
      { resource: 'salaries', level: 'READ', scope: 'ALL' },
      'ROLE_RESOURCE_UNKNOWN',
    ],
    [
      'неизвестный уровень',
      { ...CLIENTS_READ, level: 'ADMIN' },
      'ROLE_RESOURCE_UNKNOWN',
    ],
    [
      'область, которую модуль не ограничивает',
      { ...CLIENTS_READ, scope: 'SELF' },
      'ROLE_SCOPE_NOT_ALLOWED',
    ],
  ])('%s — запрет', (_name, grant, code) => {
    expect(codes(diffRole(null, draft({ grants: [grant] }), 0))).toEqual([
      code,
    ]);
  });

  it('право не по каталогу уровень не повышает: прав оно не даёт', () => {
    const unknown = {
      resource: 'salaries',
      level: 'READ',
      scope: 'ALL',
    } as const;

    expect(diffRole(null, draft({ grants: [unknown] }), 0).level.to).toBe(
      'STANDARD',
    );
  });

  it('требование уровня: нужен ресурс не ниже уровня, в той же области или во всех', () => {
    const write = {
      resource: 'employees',
      level: 'WRITE',
      scope: 'ALL',
    } as const;
    const needed = [
      { resource: 'employee_contacts', level: 'READ', scope: 'ALL' },
      { resource: 'employee_notes', level: 'READ', scope: 'ALL' },
      { resource: 'compensation', level: 'READ', scope: 'ALL' },
    ] as const;

    const missing = diffRole(null, draft({ grants: [write] }), 0).problems;
    const complete = diffRole(null, draft({ grants: [write, ...needed] }), 0);

    expect(missing.map(({ details }) => details.requiredResource)).toEqual([
      'employee_contacts',
      'employee_notes',
      'compensation',
    ]);
    expect(new Set(missing.map(({ code }) => code))).toEqual(
      new Set(['ROLE_REQUIRES_RESOURCE']),
    );
    expect(complete.problems).toEqual([]);
  });

  it('требование не выполняет то же право в другой узкой области', () => {
    const requisites = {
      resource: 'client_requisites',
      level: 'READ',
      scope: 'RESPONSIBLE',
    } as const;
    const assigned = {
      resource: 'clients',
      level: 'MINIMAL',
      scope: 'ASSIGNED',
    } as const;

    expect(
      codes(diffRole(null, draft({ grants: [requisites, assigned] }), 0)),
    ).toEqual(['ROLE_REQUIRES_RESOURCE']);
    expect(
      codes(
        diffRole(
          null,
          draft({ grants: [requisites, { ...assigned, scope: 'ALL' }] }),
          0,
        ),
      ),
    ).toEqual([]);
  });

  it.each<[string, Partial<RoleDraft>]>([
    ['FIXED без направлений', { directionMode: 'FIXED', directionIds: [] }],
    ['направления у роли ALL', { directionMode: 'ALL', directionIds: ['a'] }],
    [
      'направления у роли ON_ASSIGNMENT',
      { directionMode: 'ON_ASSIGNMENT', directionIds: ['a'] },
    ],
  ])('%s — ROLE_DIRECTIONS_INVALID', (_name, overrides) => {
    expect(codes(diffRole(null, draft(overrides), 0))).toEqual([
      'ROLE_DIRECTIONS_INVALID',
    ]);
  });

  describe('у роли есть держатели (решение ПМ №34)', () => {
    const before = saved({ grants: [CLIENTS_READ] });

    it('повысить уровень нельзя', () => {
      const diff = diffRole(before, draft({ grants: [CLIENTS_WRITE] }), 2);

      expect(diff.problems).toEqual([
        {
          code: 'ROLE_LEVEL_RAISE_HAS_HOLDERS',
          details: { from: 'STANDARD', to: 'MANAGEMENT', holders: 2 },
        },
      ]);
    });

    it('без держателей — можно', () => {
      expect(
        diffRole(before, draft({ grants: [CLIENTS_WRITE] }), 0).problems,
      ).toEqual([]);
    });

    it('понизить уровень можно', () => {
      const sensitive = saved({ grants: [CLIENTS_WRITE] });

      const diff = diffRole(sensitive, draft({ grants: [CLIENTS_READ] }), 5);

      expect(diff.level).toEqual({ from: 'MANAGEMENT', to: 'STANDARD' });
      expect(diff.problems).toEqual([]);
    });

    it('сменить режим направлений нельзя, поменять направления FIXED — можно', () => {
      const fixed = saved({ directionMode: 'FIXED', directionIds: ['a'] });

      expect(
        codes(diffRole(before, draft({ directionMode: 'ON_ASSIGNMENT' }), 1)),
      ).toEqual(['ROLE_DIRECTION_MODE_HAS_HOLDERS']);
      expect(
        codes(
          diffRole(
            fixed,
            draft({ directionMode: 'FIXED', directionIds: ['b'] }),
            1,
          ),
        ),
      ).toEqual([]);
    });
  });

  it('assertRoleValid бросает первую проблему, без проблем — ничего', () => {
    const invalid = diffRole(
      null,
      draft({ grants: [{ ...CLIENTS_READ, scope: 'SELF' }] }),
      0,
    );

    expect(() => {
      assertRoleValid(invalid);
    }).toThrow(DomainError);
    expect(() => {
      assertRoleValid(diffRole(null, draft(), 0));
    }).not.toThrow();
  });
});
