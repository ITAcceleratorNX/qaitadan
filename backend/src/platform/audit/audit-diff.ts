/**
 * Разница между состояниями сущности для журнала изменений (§5.6 плана).
 * Чистая функция: без Prisma и Nest.
 */
export type AuditValue =
  | string
  | number
  | boolean
  | null
  | AuditValue[]
  | { [key: string]: AuditValue };

export type AuditChanges = Record<string, { from: AuditValue; to: AuditValue }>;

type EntityState = Readonly<Record<string, unknown>>;

const REDACTED = '[REDACTED]';

/** Секреты: в журнал попадает только факт изменения, но не значения. */
const SECRET_FIELDS = new Set([
  'password',
  'passwordHash',
  'refreshToken',
  'refreshTokenHash',
  'accessToken',
]);

/** Технические поля меняются при каждом обновлении и ничего не говорят о сути изменения. */
const IGNORED_FIELDS = new Set(['createdAt', 'updatedAt', 'version']);

/** Приводит значение к JSON: Decimal, Date и bigint — к строке без потери точности. */
function toAuditValue(value: unknown): AuditValue {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return value.toString();
  return JSON.parse(
    JSON.stringify(value, (_key, nested: unknown) =>
      typeof nested === 'bigint' ? nested.toString() : nested,
    ),
  ) as AuditValue;
}

/**
 * before = null — создание, after = null — удаление. Возвращает только изменившиеся поля.
 */
export function diffChanges(
  before: EntityState | null,
  after: EntityState | null,
): AuditChanges {
  const fields = new Set([
    ...Object.keys(before ?? {}),
    ...Object.keys(after ?? {}),
  ]);
  const changes: AuditChanges = {};

  for (const field of fields) {
    if (IGNORED_FIELDS.has(field)) continue;
    const from = toAuditValue(before?.[field]);
    const to = toAuditValue(after?.[field]);
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    changes[field] = SECRET_FIELDS.has(field)
      ? { from: REDACTED, to: REDACTED }
      : { from, to };
  }
  return changes;
}
