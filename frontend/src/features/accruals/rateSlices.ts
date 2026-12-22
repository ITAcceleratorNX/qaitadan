import { z } from 'zod';

const schema = z.object({
  slices: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      workingDays: z.number(),
      sliceWorkingDays: z.number(),
    }),
  ),
});

/**
 * Отрезки договора в разбивке ставки за проект: при продлении в середине месяца их два.
 * В API разбивка — произвольный JSON, у других видов начислений отрезков нет.
 */
export function rateSlices(breakdown: unknown) {
  const parsed = schema.safeParse(breakdown);
  return parsed.success ? parsed.data.slices : [];
}
