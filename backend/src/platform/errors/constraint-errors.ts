import type { ErrorCode } from './error-catalog';

/**
 * Нарушенное ограничение БД → доменный код ошибки (§9.3 плана). Доменные PR добавляют сюда
 * строку вместе с миграцией, которая создаёт ограничение. Ключ:
 *   - CHECK, внешний ключ, EXCLUDE, триггер — имя: fk_projects_deal_direction;
 *   - UNIQUE и первичный ключ — «Модель(колонки)»: 'Project(deal_id)'. Имени такого
 *     ограничения Prisma не сообщает. При вложенном создании модель в ключе — внешняя.
 * Если ключа нет в реестре, используется общий код по типу нарушения (UNIQUE_VIOLATION и т.д.).
 */
export const CONSTRAINT_ERRORS: Readonly<Record<string, ErrorCode>> = {
  'ExchangeRate(currency,rate_date)': 'EXCHANGE_RATE_EXISTS',
  fk_directions_prolongation_owner_project_role_id: 'PROJECT_ROLE_NOT_FOUND',
};
