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

/** Источник без пути и завершающего «/»: так его присылает браузер в заголовке Origin. */
const origin = z.string().refine((value) => {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}, 'must be an origin without a path, e.g. https://crm.example.kz');

/** Пустое значение из env-файла (SENTRY_DSN=) означает «не задано». */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    schema.optional(),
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
    /** Срок access-токена. Не больше 15 минут: это предел из §12.2. */
    ACCESS_TOKEN_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(900)
      .default(900),
    /** Срок сессии с момента входа. Обновление токена его не продлевает. */
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(14),
    /** Адрес, по которому открывают фронтенд. С других сайтов сессию обновить нельзя (CSRF). */
    APP_ORIGIN: origin.default('http://localhost:5173'),
    /** Разрешённые источники CORS через запятую. Пусто — CORS выключен (фронт и API на одном домене). */
    CORS_ORIGINS: csvList.pipe(z.array(origin)).default([]),
    /** Сколько reverse proxy стоит перед приложением (для реального IP клиента). */
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    /**
     * Сколько экземпляр ещё отвечает после SIGTERM. За это время reverse proxy должен
     * заметить, что он не готов: нужно больше, чем интервал и таймаут его проверки.
     */
    SHUTDOWN_DELAY_SECONDS: z.coerce.number().int().min(0).max(60).default(0),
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
    /** Порт GET /metrics для Prometheus, только во внутренней сети. 0 — любой свободный (тесты). */
    METRICS_PORT: z.coerce.number().int().min(0).max(65535).default(9464),
    /** Куда отправлять ошибки (Sentry или GlitchTip). Пусто — никуда. */
    SENTRY_DSN: optional(z.url({ protocol: /^https?$/ })),
    /** Окружение в Sentry: staging или production. По умолчанию — NODE_ENV. */
    SENTRY_ENVIRONMENT: optional(z.string().regex(/^[a-z0-9-]{1,32}$/)),
    /** Версия сборки (SHA коммита). Задаётся при сборке образа, см. backend/Dockerfile. */
    APP_RELEASE: optional(z.string().regex(/^[A-Za-z0-9._-]{1,64}$/)),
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
    const deployed =
      env.NODE_ENV === 'staging' || env.NODE_ENV === 'production';
    // Значение по умолчанию — http, поэтому адрес придётся задать явно
    if (deployed && !env.APP_ORIGIN.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['APP_ORIGIN'],
        message: 'set the public https:// address of the application',
      });
    }
    // Ошибки содержат requestId и id пользователя: по сети — только в зашифрованном виде
    if (deployed && env.SENTRY_DSN?.startsWith('http://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['SENTRY_DSN'],
        message: 'must use https://',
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
