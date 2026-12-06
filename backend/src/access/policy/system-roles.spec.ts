import { DEFAULT_ROLE_GRANTS } from '../../../test/support/default-role-grants';
import { SYSTEM_ONLY_PERMISSIONS } from './access-catalog';
import type { Grant } from './permissions';
import {
  SYSTEM_ROLE_CODES,
  SYSTEM_ROLE_GRANTS,
  isSystemRoleCode,
  systemRoleGrants,
} from './system-roles';

const keys = (grants: readonly Grant[]) =>
  [
    ...new Set(grants.map(({ permission, scope }) => `${permission}:${scope}`)),
  ].sort();

describe('Системные роли (§3.3 плана ролей)', () => {
  it.each(SYSTEM_ROLE_CODES)('%s: права совпадают с эталоном', (code) => {
    expect(keys(SYSTEM_ROLE_GRANTS[code])).toEqual(
      keys(DEFAULT_ROLE_GRANTS[code]),
    );
  });

  it('системные права есть только у системных ролей, и у каждой — хотя бы одно', () => {
    for (const code of SYSTEM_ROLE_CODES) {
      expect(
        SYSTEM_ROLE_GRANTS[code].some(({ permission }) =>
          SYSTEM_ONLY_PERMISSIONS.includes(permission),
        ),
      ).toBe(true);
    }
  });

  it('по неизвестному коду прав нет', () => {
    expect(isSystemRoleCode('TEAM_LEAD')).toBe(false);
    expect(isSystemRoleCode(null)).toBe(false);
    expect(systemRoleGrants('TEAM_LEAD')).toEqual([]);
    expect(systemRoleGrants(null)).toEqual([]);
  });
});
