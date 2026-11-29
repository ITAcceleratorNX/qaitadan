import { BadRequestException } from '@nestjs/common';

/** Normalize optional YYYY-MM-DD (or ISO) to a Date at UTC midnight, or null. */
export function parseOptionalDate(
  value: string | null | undefined,
): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const day = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new BadRequestException(`Invalid date: ${value}`);
  }
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`Invalid date: ${value}`);
  }
  return date;
}

export function assertValidPeriod(from?: Date | null, to?: Date | null) {
  if (from && to && from.getTime() > to.getTime()) {
    throw new BadRequestException(
      'validFrom must be earlier than or equal to validTo',
    );
  }
}

export function toDateString(value: Date | null | undefined): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
}
