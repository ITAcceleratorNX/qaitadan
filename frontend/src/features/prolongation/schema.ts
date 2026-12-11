import { z } from 'zod';
import { optionalText, orNull } from '../../shared/lib/schema';

/** Размеры полей — как в backend (prolongation.dto.ts). */
export const reportSchema = z.object({
  reportReady: z.boolean(),
  reportComment: optionalText(2000),
  reportUrl: optionalText(500).refine(
    (value) => value === '' || /^https?:\/\/\S+$/.test(value),
    'Ссылка: начинается с http:// или https://',
  ),
});
export type ReportForm = z.infer<typeof reportSchema>;
export const reportBody = (values: ReportForm, version: number) => ({
  version,
  reportReady: values.reportReady,
  reportComment: orNull(values.reportComment),
  reportUrl: orNull(values.reportUrl),
});

/** Проведённый созвон — с датой и итогами: то же правило проверяет база. */
export const callSchema = z
  .object({
    callAt: z.string(),
    callHeld: z.boolean(),
    callSummary: optionalText(4000),
    callFeedback: optionalText(4000),
    nextPlan: optionalText(4000),
  })
  .refine((v) => !v.callHeld || v.callAt !== '', {
    path: ['callAt'],
    error: 'Укажите дату и время созвона',
  })
  .refine((v) => !v.callHeld || v.callSummary.trim() !== '', {
    path: ['callSummary'],
    error: 'Опишите итоги созвона',
  });
export type CallForm = z.infer<typeof callSchema>;
export const callBody = (values: CallForm, version: number) => ({
  version,
  // datetime-local — местное время; сервер получает момент с часовым поясом
  callAt: values.callAt ? new Date(values.callAt).toISOString() : null,
  callHeld: values.callHeld,
  callSummary: orNull(values.callSummary),
  callFeedback: orNull(values.callFeedback),
  nextPlan: orNull(values.nextPlan),
});

/** «Не продлён» без причины не сохраняется (§4). */
export const decisionSchema = z
  .object({
    result: z.enum(['EXTENDED', 'NOT_EXTENDED']),
    refusalReasonId: z.string(),
    comment: optionalText(2000),
  })
  .refine((v) => v.result !== 'NOT_EXTENDED' || v.refusalReasonId !== '', {
    path: ['refusalReasonId'],
    error: 'Выберите причину непродления',
  });
export type DecisionForm = z.infer<typeof decisionSchema>;
export const decisionBody = (values: DecisionForm, version: number) => ({
  version,
  result: values.result,
  ...(values.result === 'NOT_EXTENDED'
    ? {
        refusalReasonId: values.refusalReasonId,
        comment: orNull(values.comment),
      }
    : {}),
});

/** Значение для input datetime-local из момента API. */
export function toLocalInput(instant: string | null | undefined) {
  if (!instant) return '';
  const date = new Date(instant);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
