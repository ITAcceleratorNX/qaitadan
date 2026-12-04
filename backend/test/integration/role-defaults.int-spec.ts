import { PrismaClient } from '@prisma/client';
import { findLevel } from '../../src/access/policy/access-catalog';
import { roleLevel } from '../../src/access/policy/account-level';
import type { Grant } from '../../src/access/policy/permissions';
import {
  type RoleDefinition,
  needsDirections,
  permissionsOf,
} from '../../src/access/policy/role-definition';
import {
  ROLE_ORDER,
  ROLE_SELECT,
  toRoleDefinition,
} from '../../src/access/policy/role-rows';
import { type TestDatabase, createTestDatabase } from '../support/database';
import {
  DEFAULT_ROLE_GRANTS,
  DEFAULT_ROLE_LEVELS,
} from '../support/default-role-grants';
import {
  ARCHIVED_ROLES,
  ROLES,
  type Role,
  needsDirections as neededDirectionsBefore,
} from '../support/roles';

const keys = (grants: readonly Grant[]) =>
  [
    ...new Set(grants.map(({ permission, scope }) => `${permission}:${scope}`)),
  ].sort();

/**
 * Роли по умолчанию из базовой миграции (PR-R2, §8 плана ролей) дают ровно те права и
 * уровни, что матрица в коде до переноса ролей в базу: её копия — default-role-grants.ts.
 */
describe('Роли по умолчанию в базе', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;
  let roles: RoleDefinition[];

  const byCode = (code: Role): RoleDefinition => {
    const role = roles.find((candidate) => candidate.code === code);
    if (!role) throw new Error(`Role ${code} not found`);
    return role;
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    prisma = new PrismaClient({ datasourceUrl: database.url });
    const rows = await prisma.role.findMany({
      select: ROLE_SELECT,
      orderBy: ROLE_ORDER,
    });
    roles = rows.map(toRoleDefinition);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  it('роли и их порядок те же, что до переноса в базу', () => {
    expect(roles.map(({ code }) => code)).toEqual(ROLES);
  });

  it.each(ROLES)('%s даёт те же права', (code) => {
    expect(keys(permissionsOf(byCode(code)))).toEqual(
      keys(DEFAULT_ROLE_GRANTS[code]),
    );
  });

  it.each(ROLES)('%s: тот же уровень', (code) => {
    const role = byCode(code);

    expect(role.isActive ? roleLevel(role) : 'CLOSED').toBe(
      DEFAULT_ROLE_LEVELS[code],
    );
  });

  it('системные роли — администратор, CEO и опер. директор, их права только в коде', () => {
    const system = roles.filter(({ isSystem }) => isSystem);

    expect(system.map(({ code }) => code)).toEqual([
      'ADMIN',
      'CEO',
      'OPERATIONS_DIRECTOR',
    ]);
    expect(system.flatMap(({ grants }) => grants)).toEqual([]);
  });

  it('направления выбирают при выдаче тем же ролям, остальные действуют везде', () => {
    expect(
      roles.filter((role) => needsDirections(role)).map(({ code }) => code),
    ).toEqual(ROLES.filter(neededDirectionsBefore));
    expect(
      roles.filter(({ directionMode }) => directionMode === 'FIXED'),
    ).toEqual([]);
  });

  it('в архиве — менеджер по продажам и юрист', () => {
    expect(
      roles.filter(({ isActive }) => !isActive).map(({ code }) => code),
    ).toEqual(ARCHIVED_ROLES);
  });

  it('каждая строка role_grants — уровень каталога в допустимой области', () => {
    const unknown = roles.flatMap(({ code, grants }) =>
      grants
        .filter(
          ({ resource, level, scope }) =>
            !findLevel(resource, level)?.scopes.includes(scope),
        )
        .map((grant) => ({ code, ...grant })),
    );

    expect(unknown).toEqual([]);
  });

  it('требования уровней выполнены: уровень не ниже, в той же области или во всех', () => {
    const missing = roles.flatMap(({ code, grants }) =>
      grants.flatMap(({ resource, level, scope }) =>
        (findLevel(resource, level)?.requires ?? [])
          .filter(
            (required) =>
              !grants.some(
                (held) =>
                  held.resource === required.resource &&
                  (held.scope === scope || held.scope === 'ALL') &&
                  isAtLeast(held.resource, held.level, required.level),
              ),
          )
          .map((required) => ({ code, resource, scope, required })),
      ),
    );

    expect(missing).toEqual([]);
  });
});

/** Уровни ресурса вложены: более широкий включает более узкий. */
function isAtLeast(resource: string, held: string, required: string): boolean {
  const heldLevel = findLevel(resource, held);
  const requiredLevel = findLevel(resource, required);
  return Boolean(
    heldLevel &&
    requiredLevel &&
    requiredLevel.permissions.every((permission) =>
      heldLevel.permissions.includes(permission),
    ),
  );
}
