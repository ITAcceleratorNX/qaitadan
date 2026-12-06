import { parseArgs } from 'node:util';
import {
  MAX_ROLE_CODE_LENGTH,
  ROLE_CODE,
} from '../access/policy/role-definition';

/** Изменить существующую учётную запись можно только этими действиями. */
const ROLE_ACTIONS = ['grant-role', 'revoke-role'] as const;
const ACCOUNT_ACTIONS = ['reset-password', 'deactivate', 'activate'] as const;

interface Target {
  readonly email: string;
  /** Кто согласовал и почему: попадает в журнал. */
  readonly reason: string;
}

export type AccountCommand = Target &
  (
    | {
        readonly action: 'create';
        readonly role: string;
        readonly name: string;
      }
    | {
        readonly action: 'grant-role';
        readonly role: string;
        /** Коды направлений: нужны ролям, у которых их выбирают при выдаче. */
        readonly directions: readonly string[];
      }
    | { readonly action: 'revoke-role'; readonly role: string }
    | { readonly action: (typeof ACCOUNT_ACTIONS)[number] }
  );

export const CREATE_USAGE =
  'Usage: create-user --role <ADMIN|CEO|OPERATIONS_DIRECTOR> --email <email> --name "<full name>" --reason "<who approved it and why>"';

export const MANAGE_USAGE = [
  'Usage: manage-user <action> --email <email> --reason "<who approved it and why>" [--role <role>] [--directions <codes>]',
  `  Actions with --role:    ${ROLE_ACTIONS.join(', ')}`,
  '  --directions:           only for grant-role, for example ADWAVE,QAITADAN',
  `  Actions without --role: ${ACCOUNT_ACTIONS.join(', ')}`,
].join('\n');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_NAME_LENGTH = 2;
const MIN_REASON_LENGTH = 10;
/** Длина колонки audit_log.reason. */
const MAX_REASON_LENGTH = 500;

type Values = Readonly<Record<string, string | undefined>>;

/** Неизвестный параметр — ошибка: опечатка не должна молча менять смысл команды. */
function parse(
  args: readonly string[],
  names: readonly string[],
  allowPositionals: boolean,
): { values: Values; positionals: string[] } {
  const { values, positionals } = parseArgs({
    args: [...args],
    options: Object.fromEntries(
      names.map((name) => [name, { type: 'string' as const }]),
    ),
    allowPositionals,
  });
  return { values: values, positionals };
}

function readTarget(values: Values, usage: string): Target {
  const email = values.email?.trim();
  const reason = values.reason?.trim();
  if (!email || !reason) throw new Error(usage);
  if (!EMAIL.test(email)) throw new Error(`Invalid email: ${email}`);
  if (reason.length < MIN_REASON_LENGTH || reason.length > MAX_REASON_LENGTH) {
    throw new Error(
      `Reason must be ${MIN_REASON_LENGTH} to ${MAX_REASON_LENGTH} characters: who approved it and why`,
    );
  }
  return { email, reason };
}

/** Есть ли такая роль, проверяет база: роли настраивают в CRM (ADR-26). */
function readRole(value: string | undefined, usage: string): string {
  if (!value) throw new Error(usage);
  if (value.length > MAX_ROLE_CODE_LENGTH || !ROLE_CODE.test(value)) {
    throw new Error(
      `Unknown role: ${value}. A role code looks like CEO or TEAM_LEAD`,
    );
  }
  return value;
}

function readDirections(value = ''): string[] {
  const codes = value.split(',').map((code) => code.trim());
  return [...new Set(codes.filter(Boolean))];
}

export function parseCreateCommand(args: readonly string[]): AccountCommand {
  const { values } = parse(args, ['role', 'email', 'name', 'reason'], false);
  const target = readTarget(values, CREATE_USAGE);
  const role = readRole(values.role, CREATE_USAGE);
  const name = values.name?.trim() ?? '';
  if (name.length < MIN_NAME_LENGTH) {
    throw new Error(`Full name must be at least ${MIN_NAME_LENGTH} characters`);
  }
  return { action: 'create', ...target, role, name };
}

export function parseManageCommand(args: readonly string[]): AccountCommand {
  const { values, positionals } = parse(
    args,
    ['role', 'directions', 'email', 'reason'],
    true,
  );
  const [name, ...extra] = positionals;
  const roleAction = ROLE_ACTIONS.find((action) => action === name);
  const accountAction = ACCOUNT_ACTIONS.find((action) => action === name);
  if (extra.length > 0) throw new Error(MANAGE_USAGE);

  if (roleAction === 'grant-role') {
    return {
      action: roleAction,
      ...readTarget(values, MANAGE_USAGE),
      role: readRole(values.role, MANAGE_USAGE),
      directions: readDirections(values.directions),
    };
  }
  // Направления снимаются вместе с ролью; в остальных действиях они не нужны
  if (values.directions !== undefined) throw new Error(MANAGE_USAGE);
  if (roleAction) {
    const target = readTarget(values, MANAGE_USAGE);
    const role = readRole(values.role, MANAGE_USAGE);
    return { action: roleAction, ...target, role };
  }
  // Лишняя роль, скорее всего, означает, что перепутали действие
  if (accountAction && values.role === undefined) {
    return { action: accountAction, ...readTarget(values, MANAGE_USAGE) };
  }
  throw new Error(MANAGE_USAGE);
}
