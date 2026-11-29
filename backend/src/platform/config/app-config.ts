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

  get swaggerEnabled(): boolean {
    return this.env.SWAGGER_ENABLED ?? !this.isProduction;
  }
}
