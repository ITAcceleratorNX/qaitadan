import type { ErrorCode } from './error-catalog';

/**
 * Ошибка бизнес-правила. Домен и use case бросают её вместо HttpException:
 * домен не знает об HTTP, статус и текст берутся из каталога (§11.3).
 */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details?: Readonly<Record<string, unknown>>,
  ) {
    super(code);
    this.name = 'DomainError';
  }
}
