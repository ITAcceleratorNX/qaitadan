import { z } from 'zod';
import { today } from '../../../shared/lib/format';
import { requiredText } from '../../../shared/lib/schema';

/** Цена и состав подтверждаемого КП на клиенте не редактируются. */
export const confirmationSchema = z.object({
  proposalId: z.string().min(1, 'Выберите отправленное финальное КП'),
  confirmedOn: z
    .string()
    .min(1, 'Укажите дату подтверждения')
    .refine((v) => v <= today(), 'Дата подтверждения не может быть в будущем'),
  comment: requiredText(4000),
});
export type ConfirmationValues = z.infer<typeof confirmationSchema>;
