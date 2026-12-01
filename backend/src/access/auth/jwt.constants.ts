/** Токен другой системы или другого назначения не подойдёт, даже если секрет совпал. */
export const JWT_ALGORITHM = 'HS256';
export const JWT_ISSUER = 'qaitadan-crm';
export const JWT_AUDIENCE = 'qaitadan-crm-api';

/** Роли и статус в токен не входят: они читаются из БД на каждый запрос. */
export interface JwtPayload {
  readonly sub: string;
  /** Сессия: после её отзыва токен сразу перестаёт работать. */
  readonly sid: string;
}
