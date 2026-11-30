import { ValidateIf } from 'class-validator';

/**
 * Поле можно не передавать, но null недопустим. Для колонок NOT NULL вместо @IsOptional():
 * тот пропускает и null, а он доходит до базы и возвращает 500.
 */
export const Omittable = (): PropertyDecorator =>
  ValidateIf((_, value) => value !== undefined);
