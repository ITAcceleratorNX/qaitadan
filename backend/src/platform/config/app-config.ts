import type { Env } from './env.schema';

/** Типизированная конфигурация приложения. Создаётся один раз при старте из проверенного окружения. */
export class AppConfig {
  readonly env: Readonly<Env>;

  constructor(env: Env) {
    this.env = Object.freeze({ ...env });
  }

  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  /** Без HTTPS cookie с Secure не работает, поэтому её нет только в development и test. */
  get secureCookies(): boolean {
    return !['development', 'test'].includes(this.env.NODE_ENV);
  }

  /** Сайты, с которых браузеру можно обновлять сессию. */
  get trustedOrigins(): readonly string[] {
    return [this.env.APP_ORIGIN, ...this.env.CORS_ORIGINS];
  }

  get swaggerEnabled(): boolean {
    return this.env.SWAGGER_ENABLED ?? !this.isProduction;
  }
}
