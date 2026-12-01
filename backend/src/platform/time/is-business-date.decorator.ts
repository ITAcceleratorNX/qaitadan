import { ValidateBy } from 'class-validator';
import { isBusinessDate } from './business-date';

/** Существующая календарная дата YYYY-MM-DD: 2026-02-30 не пройдёт. */
export function IsBusinessDate(): PropertyDecorator {
  return ValidateBy({
    name: 'isBusinessDate',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && isBusinessDate(value),
      defaultMessage: () => '$property must be an existing date YYYY-MM-DD',
    },
  });
}
