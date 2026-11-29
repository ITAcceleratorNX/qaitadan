import { z } from 'zod';

/** Значения из .env.example, которые нельзя оставить в production. */
const PLACEHOLDER_PREFIX = 'change-me';

const booleanString = z
  .enum(['true', 'false'])
  // z.coerce.boolean() превращает строку "false" в true, поэтому разбираем явно
  .transform((value) => value === 'true');

const csvList = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0),
);

/**
 * Схема переменных окружения (§11.2 плана). Единственное место, где читается process.env:
 * остальной код получает типизированный AppConfig через DI.
 */
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'staging', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\//, 'must be a PostgreSQL connection string'),
    JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^\d+[smhd]$/, 'use a duration like 15m, 8h or 1d')
      .default('8h')
      // Формат проверен регуляркой выше; тип нужен для signOptions.expiresIn
      .transform((value) => value as `${number}${'s' | 'm' | 'h' | 'd'}`),
    /** Разрешённые источники CORS через запятую. Пусто — CORS выключен (фронт и API на одном домене). */
    CORS_ORIGINS: csvList.default([]),
    /** Сколько reverse proxy стоит перед приложением (для реального IP клиента). */
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    BODY_LIMIT: z
      .string()
      .regex(/^\d+(kb|mb)$/)
      .default('1mb'),
    /** По умолчанию Swagger включён везде, кроме production. */
    SWAGGER_ENABLED: booleanString.optional(),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    BUSINESS_TIMEZONE: z.literal('Asia/Almaty').default('Asia/Almaty'),
  })
  .superRefine((env, ctx) => {
    if (
      env.NODE_ENV === 'production' &&
      env.JWT_SECRET.startsWith(PLACEHOLDER_PREFIX)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message:
          'placeholder secret from .env.example is not allowed in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Проверяет окружение и падает со списком всех ошибок, не раскрывая значений. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(
      `Invalid environment configuration:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
