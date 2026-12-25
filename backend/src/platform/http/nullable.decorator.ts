import { ValidateIf } from 'class-validator';

/**
 * Поле обязательно, но может быть null: пропуск и «нет значения» — разные ответы. Для поля,
 * которое можно не передавать, есть @Omittable().
 */
export const Nullable = (): PropertyDecorator =>
  ValidateIf((_, value) => value !== null);
