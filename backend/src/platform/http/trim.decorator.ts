import { Transform } from 'class-transformer';

/** Убирает пробелы по краям строки; остальные значения не меняет, их отклонит проверка типа. */
export const Trim = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/** То же, и пустая строка становится null: так поле очищают. */
export const TrimToNull = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  );
