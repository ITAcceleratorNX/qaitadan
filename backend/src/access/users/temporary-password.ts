import {
  generatePassword,
  hashPassword,
} from '../../platform/security/password';

const TTL_MS = 72 * 60 * 60 * 1000;

export interface TemporaryPassword {
  /** Показывается один раз тому, кто его запросил; в базе — только хеш. */
  readonly password: string;
  readonly data: {
    readonly passwordHash: string;
    readonly temporaryPasswordExpiresAt: Date;
  };
}

/** Медленная операция (bcrypt): вызывайте до транзакции. */
export async function issueTemporaryPassword(
  now: Date,
): Promise<TemporaryPassword> {
  const password = generatePassword();
  return {
    password,
    data: {
      passwordHash: await hashPassword(password),
      temporaryPasswordExpiresAt: new Date(now.getTime() + TTL_MS),
    },
  };
}

interface WithTemporaryPassword {
  readonly temporaryPasswordExpiresAt: Date | null;
}

export function mustChangePassword(user: WithTemporaryPassword): boolean {
  return user.temporaryPasswordExpiresAt !== null;
}

export function isTemporaryPasswordExpired(
  user: WithTemporaryPassword,
  now: Date,
): boolean {
  const { temporaryPasswordExpiresAt: expiresAt } = user;
  return expiresAt !== null && expiresAt <= now;
}
