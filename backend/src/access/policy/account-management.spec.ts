import { Role } from '@prisma/client';
import { DomainError } from '../../platform/errors/domain-error';
import { AccessContext } from './access-context';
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

const inApp = (actor: Role[], before: Role[], after: Role[]) =>
  outcome(() => {
    assertCanManageAccount(
      new AccessContext('actor', actor, null),
      before,
      after,
    );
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
    ['выдать закрытую', ['PERFORMER'], ['SALES'], 'ROLE_CLOSED', 'ROLE_CLOSED'],
    ['снять закрытую', ['SALES'], ['PERFORMER'], 'OK', STANDARD],
    [
      'оставить закрытую',
      ['LAWYER', 'PERFORMER'],
      ['LAWYER', 'TEAM_LEAD'],
      'OK',
      STANDARD,
    ],
    [
      'закрытая и защищённая',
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
    ['закрытая роль', ['CEO'], ['CEO', 'LAWYER'], 'ROLE_CLOSED'],
  ])('команда на сервере: %s', (_name, before, after, expected) => {
    expect(
      outcome(() => {
        assertServerCanManageAccount(before, after);
      }),
    ).toBe(expected);
  });
});
