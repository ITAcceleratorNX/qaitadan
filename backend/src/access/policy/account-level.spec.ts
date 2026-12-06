import { definitionOf } from '../../../test/support/access';
import type { Role } from '../../../test/support/roles';
import type { ResourceGrant } from './access-catalog';
import { accountLevel, isLevelRaised, roleLevel } from './account-level';
import type { RoleDefinition } from './role-definition';

const role = (
  grants: readonly ResourceGrant[],
  overrides: Partial<RoleDefinition> = {},
): RoleDefinition => ({ ...definitionOf('PERFORMER'), grants, ...overrides });

describe('Уровень роли вычисляется по её правам (§3.5 плана ролей)', () => {
  it.each<[string, RoleDefinition, string]>([
    ['системная', { ...definitionOf('ADMIN'), grants: [] }, 'SERVER'],
    ['без прав', role([]), 'STANDARD'],
    [
      'обычные права на чужие записи',
      role([
        { resource: 'tasks', level: 'READ', scope: 'ALL' },
        { resource: 'clients', level: 'READ', scope: 'ASSIGNED' },
      ]),
      'STANDARD',
    ],
    [
      'деньги своих сделок',
      role([{ resource: 'deal_finance', level: 'READ', scope: 'RESPONSIBLE' }]),
      'MANAGEMENT',
    ],
    [
      'изменение справочников',
      role([{ resource: 'references', level: 'WRITE', scope: 'ALL' }]),
      'MANAGEMENT',
    ],
    [
      'свои начисления (SELF) уровень не повышают',
      role([{ resource: 'accruals', level: 'BASIS', scope: 'SELF' }]),
      'STANDARD',
    ],
    [
      'начисления всех',
      role([{ resource: 'accruals', level: 'READ', scope: 'ALL' }]),
      'MANAGEMENT',
    ],
    [
      'архивная роль считается по правам',
      role([{ resource: 'invoices', level: 'READ', scope: 'ALL' }], {
        isActive: false,
      }),
      'MANAGEMENT',
    ],
    [
      'строка, которой нет в каталоге, прав не даёт и уровень не меняет',
      role([{ resource: 'unknown', level: 'READ', scope: 'ALL' }]),
      'STANDARD',
    ],
  ])('%s → %s', (_name, definition, expected) => {
    expect(roleLevel(definition)).toBe(expected);
  });
});

describe('Уровень учётной записи — самый строгий из её ролей', () => {
  const defs = (roles: readonly Role[]) => roles.map(definitionOf);

  it.each<[Role[], string]>([
    [[], 'STANDARD'],
    [['PERFORMER', 'TEAM_LEAD'], 'STANDARD'],
    [['SALES'], 'STANDARD'],
    [['PERFORMER', 'SALES_HEAD'], 'MANAGEMENT'],
    [['LAWYER', 'ACCOUNTANT'], 'MANAGEMENT'],
    [['ACCOUNTANT', 'ADMIN', 'PERFORMER'], 'SERVER'],
  ])('accountLevel(%j) = %s', (roles, expected) => {
    expect(accountLevel(defs(roles))).toBe(expected);
    expect(accountLevel(defs([...roles].reverse()))).toBe(expected);
  });

  it.each<[Role[], Role[], boolean]>([
    [[], ['PERFORMER'], false],
    [['PERFORMER'], ['PERFORMER', 'FINANCIER'], true],
    [['FINANCIER'], ['FINANCIER', 'CEO'], true],
    [['SALES'], ['ACCOUNTANT'], true],
    [['FINANCIER'], ['ACCOUNTANT', 'PERFORMER'], false],
    [['CEO'], ['ADMIN'], false],
    [['CEO'], ['PERFORMER'], false],
  ])('isLevelRaised(%j → %j) = %s', (before, after, expected) => {
    expect(isLevelRaised(defs(before), defs(after))).toBe(expected);
  });
});
