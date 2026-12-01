import { createHash } from 'node:crypto';
import { clientNetwork } from './client-network';

/**
 * Правила ограничения попыток (§12.2, SEC-4). Первые freeAttempts — без задержки,
 * затем пауза растёт: 1, 2, 4, 8 и дальше 15 минут.
 */
export interface ThrottleRule {
  readonly name: string;
  readonly freeAttempts: number;
  /** Счётчик забывается, если столько времени не было попыток. */
  readonly forgetAfterSeconds: number;
  /** После успеха: reset — забыть попытки, refund — вернуть только эту. */
  readonly onSuccess: 'reset' | 'refund';
}

export interface ThrottleTarget {
  readonly rule: ThrottleRule;
  readonly key: string;
}

const HOUR = 3600;

/** Один человек ошибается в пароле: остальных это не затрагивает. */
const LOGIN_FROM_NETWORK: ThrottleRule = {
  name: 'login-pair',
  freeAttempts: 5,
  forgetAfterSeconds: 24 * HOUR,
  onSuccess: 'reset',
};

/** Перебор многих email с одного адреса. Порог с запасом: у офиса один внешний адрес. */
const NETWORK: ThrottleRule = {
  name: 'login-network',
  freeAttempts: 100,
  forgetAfterSeconds: HOUR,
  onSuccess: 'refund',
};

/**
 * Перебор одного email с многих адресов: меньше 100 ошибок в час (OWASP ASVS).
 * Порог высокий, чтобы посторонний не мог легко заблокировать вход сотруднику.
 */
const ACCOUNT: ThrottleRule = {
  name: 'login-account',
  freeAttempts: 90,
  forgetAfterSeconds: HOUR,
  onSuccess: 'refund',
};

/** Подбор текущего пароля по украденному access-токену. */
const PASSWORD_CHANGE: ThrottleRule = {
  name: 'password-change',
  freeAttempts: 5,
  forgetAfterSeconds: HOUR,
  onSuccess: 'reset',
};

/** В ключе хеш: в базе нет адресов и введённых email (их могут перепутать с паролем). */
function target(rule: ThrottleRule, ...subject: string[]): ThrottleTarget {
  const hash = createHash('sha256').update(JSON.stringify(subject));
  return { rule, key: `${rule.name}:${hash.digest('hex')}` };
}

/**
 * Порядок важен: сначала пара «сеть + email». Если она заблокирована, остальные счётчики
 * не растут, и с одного адреса нельзя заблокировать вход в чужую учётную запись.
 */
export function loginTargets(
  email: string,
  ip: string | null,
): readonly ThrottleTarget[] {
  const network = clientNetwork(ip);
  return [
    target(LOGIN_FROM_NETWORK, network, email),
    target(NETWORK, network),
    target(ACCOUNT, email),
  ];
}

export function passwordChangeTargets(
  userId: string,
): readonly ThrottleTarget[] {
  return [target(PASSWORD_CHANGE, userId)];
}
