import { ValidateBy, isISO8601 } from 'class-validator';
/** Момент со смещением, существующей датой и представлением, которое понимает Date/Prisma. */
export function IsInstant(): PropertyDecorator {
  return ValidateBy({
    name: 'isInstant',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' &&
        isISO8601(value, { strict: true }) &&
        /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
        Number.isFinite(Date.parse(value)),
      defaultMessage: () =>
        '$property должен быть моментом ISO 8601 со смещением часового пояса',
    },
  });
}
