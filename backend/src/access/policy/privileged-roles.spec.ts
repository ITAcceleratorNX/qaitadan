import { Role } from '@prisma/client';
import { AccessContext } from './access-context';
import { P } from './permissions';
import { canChangeRoles, isPrivilegedRole } from './privileged-roles';

const ALL_ROLES = Object.values(Role);

/** Решение §19.1 №25, переписанное вручную: изменение матрицы прав будет видно здесь. */
const PRIVILEGED: readonly Role[] = [
  Role.CEO,
  Role.OPERATIONS_DIRECTOR,
  Role.SALES_HEAD,
  Role.FINANCIER,
  Role.ACCOUNTANT,
  Role.LAWYER,
];

const contextFor = (...roles: Role[]) =>
  new AccessContext('actor', roles, 'employee');

describe('Роли с доступом к деньгам', () => {
  it.each(ALL_ROLES)('%s: защита совпадает с решением', (role) => {
    expect(isPrivilegedRole(role)).toBe(PRIVILEGED.includes(role));
  });

  it('все обычные роли вместе не открывают деньги агентства', () => {
    const ordinary = contextFor(
      ...ALL_ROLES.filter((role) => !isPrivilegedRole(role)),
    );
    const money = [
      P.DEAL_READ,
      P.DEAL_FINANCE_READ,
      P.CONTRACT_READ,
      P.PROJECT_FINANCE_READ,
      P.COMPENSATION_READ,
      P.COMPENSATION_WRITE,
      P.ACCRUAL_READ,
      P.INVOICE_READ,
      P.AUDIT_READ,
      P.PRIVILEGED_ROLES_GRANT,
    ];

    const opened = money.filter((p) => ordinary.scopesFor(p).has('ALL'));

    expect(opened).toEqual([]);
  });

  it('каждый, кто может выдавать такие роли, сам под защитой', () => {
    const granters = ALL_ROLES.filter((role) =>
      contextFor(role).can(P.PRIVILEGED_ROLES_GRANT),
    );

    expect(granters.sort()).toEqual(['CEO', 'OPERATIONS_DIRECTOR']);
    expect(granters.every(isPrivilegedRole)).toBe(true);
  });

  it.each<[string, Role[], Role[], Role[], boolean]>([
    ['обычные роли', ['ADMIN'], ['SALES'], ['PERFORMER', 'ADMIN'], true],
    ['новая учётная запись', ['ADMIN'], [], ['TEAM_LEAD'], true],
    ['выдать', ['ADMIN'], ['SALES'], ['SALES', 'CEO'], false],
    ['снять', ['ADMIN'], ['CEO'], ['SALES'], false],
    [
      'оставить и добавить обычную',
      ['ADMIN'],
      ['CEO'],
      ['CEO', 'SALES'],
      false,
    ],
    ['CEO выдаёт', ['CEO'], [], ['FINANCIER'], true],
    [
      'опер. директор снимает',
      ['OPERATIONS_DIRECTOR'],
      ['CEO'],
      ['SALES'],
      true,
    ],
    ['администратор + CEO', ['ADMIN', 'CEO'], [], ['ACCOUNTANT'], true],
  ])('canChangeRoles: %s', (_name, actor, before, after, expected) => {
    expect(canChangeRoles(contextFor(...actor), before, after)).toBe(expected);
  });
});
