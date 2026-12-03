import { AppConfig } from './app-config';
import { validateEnv } from './env.schema';

const BASE = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(40),
};

describe('Конфигурация входа', () => {
  it('значения по умолчанию безопасны: 15 минут и 14 дней', () => {
    expect(validateEnv(BASE)).toMatchObject({
      ACCESS_TOKEN_TTL_SECONDS: 900,
      SESSION_TTL_DAYS: 14,
    });
  });

  it.each([
    ['access-токен дольше 15 минут', { ACCESS_TOKEN_TTL_SECONDS: '901' }],
    ['сессия дольше 30 дней', { SESSION_TTL_DAYS: '31' }],
    ['адрес с путём', { APP_ORIGIN: 'https://crm.test.kz/' }],
    ['не адрес', { APP_ORIGIN: 'crm.test.kz' }],
    ['любой сайт в CORS', { CORS_ORIGINS: '*' }],
    ['staging без адреса фронтенда', { NODE_ENV: 'staging' }],
    [
      'production без HTTPS',
      { NODE_ENV: 'production', APP_ORIGIN: 'http://crm.test.kz' },
    ],
    ['DSN не адрес', { SENTRY_DSN: 'sentry' }],
    [
      'ошибки по сети без шифрования',
      {
        NODE_ENV: 'staging',
        APP_ORIGIN: 'https://crm.test.kz',
        SENTRY_DSN: 'http://key@sentry.test.kz/1',
      },
    ],
    ['окружение Sentry с пробелом', { SENTRY_ENVIRONMENT: 'prod uction' }],
    ['версия с переводом строки', { APP_RELEASE: 'abc\ndef' }],
  ])('приложение не запустится: %s', (_name, change) => {
    expect(() => validateEnv({ ...BASE, ...change })).toThrow(
      /Invalid environment configuration/,
    );
  });

  it.each([
    ['development', false],
    ['test', false],
    ['staging', true],
    ['production', true],
  ])('%s: cookie только по HTTPS — %s', (nodeEnv, secure) => {
    const config = new AppConfig(
      validateEnv({
        ...BASE,
        NODE_ENV: nodeEnv,
        APP_ORIGIN: 'https://crm.test.kz',
        CORS_ORIGINS: 'https://admin.test.kz',
      }),
    );

    expect(config.secureCookies).toBe(secure);
    expect(config.trustedOrigins).toEqual([
      'https://crm.test.kz',
      'https://admin.test.kz',
    ]);
  });

  it('пустой DSN из env-файла — ошибки никуда не отправляются', () => {
    expect(validateEnv({ ...BASE, SENTRY_DSN: '' })).toMatchObject({
      SENTRY_DSN: undefined,
      METRICS_PORT: 9464,
    });
  });
});
