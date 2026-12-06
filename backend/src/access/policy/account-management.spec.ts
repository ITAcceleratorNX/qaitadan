import { Role } from '../../../test/support/roles';
import { accessFor, definitionOf } from '../../../test/support/access';
import { DomainError } from '../../platform/errors/domain-error';
import {
  assertCanManageAccount,
  assertServerCanManageAccount,
} from './account-management';

/** Код ошибки или OK. */
function outcome(action: () => void): string {
  try {
    action();
    return 'OK';
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
}

const defs = (roles: readonly Role[]) => roles.map(definitionOf);

const inApp = (actor: Role[], before: Role[], after: Role[]) =>
  outcome(() => {
    assertCanManageAccount(accessFor(actor), defs(before), defs(after));
  });

const STANDARD = 'STANDARD_ACCOUNT_FORBIDDEN';
const MANAGEMENT = 'MANAGEMENT_ACCOUNT_FORBIDDEN';
const SERVER = 'SERVER_ACCOUNT_FORBIDDEN';

describe('Кто управляет учётной записью (§6.1 плана)', () => {
  it.each<[string, Role[], Role[], string, string]>([
    // название, было, стало, администратор, CEO и опер. директор
    ['создать обычную', [], ['TEAM_LEAD'], 'OK', STANDARD],
    ['создать финансиста', [], ['FINANCIER'], MANAGEMENT, 'OK'],
    ['создать CEO', [], ['CEO'], SERVER, SERVER],
    ['создать администратора', [], ['ADMIN'], SERVER, SERVER],
    ['без ролей', [], [], 'OK', STANDARD],
    ['сменить обычную', ['PERFORMER'], ['TEAM_LEAD'], 'OK', STANDARD],
    [
      'добавить защищённую к обычной',
      ['PERFORMER'],
      ['PERFORMER', 'SALES_HEAD'],
      MANAGEMENT,
      'OK',
    ],
    ['снять защищённую', ['ACCOUNTANT'], ['PERFORMER'], MANAGEMENT, 'OK'],
    [
      'добавить обычную к защищённой',
      ['ACCOUNTANT'],
      ['ACCOUNTANT', 'PERFORMER'],
      MANAGEMENT,
      'OK',
    ],
    ['тот же набор', ['ACCOUNTANT'], ['ACCOUNTANT'], MANAGEMENT, 'OK'],
    ['снять серверную', ['ADMIN'], ['PERFORMER'], SERVER, SERVER],
    ['добавить к серверной', ['CEO'], ['CEO', 'FINANCIER'], SERVER, SERVER],
    [
      'выдать архивную',
      ['PERFORMER'],
      ['SALES'],
      'ROLE_ARCHIVED',
      'ROLE_ARCHIVED',
    ],
    ['снять архивную', ['SALES'], ['PERFORMER'], 'OK', STANDARD],
    [
      'оставить архивную',
      ['LAWYER', 'PERFORMER'],
      ['LAWYER', 'TEAM_LEAD'],
      'OK',
      STANDARD,
    ],
    [
      'архивная и защищённая',
      ['LAWYER', 'FINANCIER'],
      ['FINANCIER'],
      MANAGEMENT,
      'OK',
    ],
  ])('%s', (_name, before, after, admin, management) => {
    expect(inApp(['ADMIN'], before, after)).toBe(admin);
    expect(inApp(['CEO'], before, after)).toBe(management);
    expect(inApp(['OPERATIONS_DIRECTOR'], before, after)).toBe(management);
  });

  it('обе роли сразу управляют обоими уровнями, но не серверным', () => {
    const both: Role[] = ['ADMIN', 'CEO'];

    expect(inApp(both, [], ['PERFORMER'])).toBe('OK');
    expect(inApp(both, [], ['ACCOUNTANT'])).toBe('OK');
    expect(inApp(both, ['CEO'], [])).toBe(SERVER);
  });

  it('остальные роли, даже все вместе, не управляют никем', () => {
    const others = Object.values(Role).filter(
      (role) =>
        !(['ADMIN', 'CEO', 'OPERATIONS_DIRECTOR'] as Role[]).includes(role),
    );

    expect(inApp(others, [], ['PERFORMER'])).toBe(STANDARD);
    expect(inApp(others, [], ['ACCOUNTANT'])).toBe(MANAGEMENT);
  });

  it.each<[string, Role[], Role[], string]>([
    ['создать CEO', [], ['CEO'], 'OK'],
    [
      'назначить опер. директором',
      ['PERFORMER'],
      ['OPERATIONS_DIRECTOR'],
      'OK',
    ],
    ['снять администратора', ['ADMIN'], [], 'OK'],
    ['снять вторую роль с CEO', ['CEO', 'FINANCIER'], ['CEO'], 'OK'],
    [
      'обычная учётная запись',
      ['PERFORMER'],
      ['PERFORMER'],
      'ACCOUNT_MANAGED_IN_APP',
    ],
    [
      'учётная запись финансиста',
      ['FINANCIER'],
      ['FINANCIER'],
      'ACCOUNT_MANAGED_IN_APP',
    ],
    ['архивная роль', ['CEO'], ['CEO', 'LAWYER'], 'ROLE_ARCHIVED'],
  ])('команда на сервере: %s', (_name, before, after, expected) => {
    expect(
      outcome(() => {
        assertServerCanManageAccount(defs(before), defs(after));
      }),
    ).toBe(expected);
  });
});
