import { parseCreateCommand, parseManageCommand } from './account-command';

const REASON = 'Приказ №12, согласовал CEO';
const TARGET = ['--email', ' aida@agency.kz ', '--reason', ` ${REASON} `];
const CREATE = [...TARGET, '--role', 'CEO', '--name', ' Аида Сериккызы '];

describe('Команды на сервере: разбор аргументов', () => {
  it('create-user', () => {
    expect(parseCreateCommand(CREATE)).toEqual({
      action: 'create',
      email: 'aida@agency.kz',
      reason: REASON,
      role: 'CEO',
      name: 'Аида Сериккызы',
    });
  });

  it.each(['grant-role', 'revoke-role'])('manage-user %s', (action) => {
    expect(parseManageCommand([action, ...TARGET, '--role', 'ADMIN'])).toEqual({
      action,
      email: 'aida@agency.kz',
      reason: REASON,
      role: 'ADMIN',
    });
  });

  it.each(['reset-password', 'deactivate', 'activate'])(
    'manage-user %s',
    (action) => {
      expect(parseManageCommand([action, ...TARGET])).toEqual({
        action,
        email: 'aida@agency.kz',
        reason: REASON,
      });
    },
  );

  it.each<[string, string[], RegExp]>([
    ['без параметров', [], /^Usage: create-user/],
    [
      'без основания',
      CREATE.filter((v) => !v.includes('reason') && !v.includes(REASON)),
      /^Usage/,
    ],
    ['плохой email', [...CREATE, '--email', 'nope'], /Invalid email/],
    ['короткое основание', [...CREATE, '--reason', 'надо'], /Reason must be/],
    [
      'длинное основание',
      [...CREATE, '--reason', 'я'.repeat(501)],
      /Reason must be/,
    ],
    ['короткое имя', [...CREATE, '--name', ' '], /Full name/],
    [
      'роль не в том регистре',
      [...CREATE, '--role', 'ceo'],
      /Unknown role: ceo/,
    ],
    ['неизвестный параметр', [...CREATE, '--force', 'yes'], /--force/],
    ['лишнее слово', [...CREATE, 'ADMIN'], /ADMIN/],
  ])('create-user отклоняет: %s', (_name, args, message) => {
    expect(() => parseCreateCommand(args)).toThrow(message);
  });

  it.each<[string, string[]]>([
    ['без действия', TARGET],
    ['неизвестное действие', ['delete', ...TARGET]],
    ['действие дважды', ['activate', 'deactivate', ...TARGET]],
    ['смена роли без роли', ['grant-role', ...TARGET]],
    ['отключение с ролью', ['deactivate', ...TARGET, '--role', 'ADMIN']],
    ['без основания', ['deactivate', '--email', 'aida@agency.kz']],
    ['пустое основание', ['deactivate', '--email', 'a@b.kz', '--reason', '  ']],
  ])('manage-user отклоняет: %s', (_name, args) => {
    expect(() => parseManageCommand(args)).toThrow(/^Usage: manage-user/);
  });
});
