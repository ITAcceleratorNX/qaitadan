import { z } from 'zod';
import { today } from '../../shared/lib/format';
import { requiredText } from '../../shared/lib/schema';
export const termsSchema = z
  .object({
    startsOn: z.string().min(1, 'Укажите начало'),
    endsOn: z.string().min(1, 'Укажите окончание'),
    templateVersionId: z.string(),
  })
  .refine((v) => v.endsOn >= v.startsOn, {
    error: 'Окончание не раньше начала',
    path: ['endsOn'],
  });
export type TermsValues = z.infer<typeof termsSchema>;
export const reviewSchema = z.object({
  kind: z.enum(['CLIENT', 'LEGAL', 'SENT']),
  clause: z.string().max(200),
  text: requiredText(4000),
  receivedOn: z.string().min(1, 'Укажите дату'),
  documentId: z.string(),
});
export type ReviewValues = z.infer<typeof reviewSchema>;
export const signSchema = z.object({
  signedOn: z
    .string()
    .min(1, 'Укажите дату')
    .refine((v) => v <= today(), 'Дата подписания не может быть в будущем'),
  documentId: z.string().min(1, 'Выберите подписанный комплект'),
  confirmed: z
    .boolean()
    .refine(Boolean, 'Подтвердите подписание обеими сторонами'),
});
export type SignValues = z.infer<typeof signSchema>;
export const templateSchema = z
  .object({
    name: requiredText(200),
    validFrom: z.string().min(1, 'Укажите дату'),
    validTo: z.string(),
  })
  .refine((v) => !v.validTo || v.validTo >= v.validFrom, {
    error: 'Окончание не раньше начала',
    path: ['validTo'],
  });
export type TemplateValues = z.infer<typeof templateSchema>;
