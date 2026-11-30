import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcrypt';

/** Стоимость bcrypt (§12.2 плана). Стоимость хранится в самом хеше, поэтому её можно повышать. */
const BCRYPT_ROUNDS = 12;

/** 18 случайных байт — 24 символа base64url: подобрать невозможно, удобно скопировать. */
const GENERATED_PASSWORD_BYTES = 18;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Одноразовый пароль, который показывают пользователю один раз. */
export function generatePassword(): string {
  return randomBytes(GENERATED_PASSWORD_BYTES).toString('base64url');
}
