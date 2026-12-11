import { z } from 'zod';
import { optionalText } from '../../shared/lib/schema';

/** Исключение календаря: праздник, перенос или рабочая суббота. */
export const daySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Выберите дату'),
  isWorking: z.boolean(),
  name: optionalText(200),
});
export type DayForm = z.infer<typeof daySchema>;
