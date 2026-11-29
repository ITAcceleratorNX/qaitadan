import type { ErrorCode } from './error-catalog';

/**
 * Имя ограничения или триггера БД → доменный код ошибки (§9.3 плана).
 * Доменные PR добавляют сюда строку вместе с миграцией, которая создаёт ограничение, например:
 *   uq_projects_deal_id: 'PROJECT_ALREADY_EXISTS_FOR_DEAL'.
 * Если имени нет в реестре, используется общий код по типу нарушения (UNIQUE_VIOLATION и т.д.).
 */
export const CONSTRAINT_ERRORS: Readonly<Record<string, ErrorCode>> = {};
