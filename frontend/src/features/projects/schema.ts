import { addDays } from '../../shared/lib/days';
import { z } from 'zod';
import { compare } from '../../shared/lib/decimal';
import { formatDate, formatQuantity } from '../../shared/lib/format';
import {
  money,
  optional,
  optionalText,
  orNull,
  positiveDecimal,
  requiredText,
  toDecimal,
} from '../../shared/lib/schema';
import { hasRate, payRulesBody, payRulesShape } from '../rates/payRules';

/** Размеры полей — как в backend (project.dto.ts). */
export const editProjectSchema = z.object({
  name: requiredText(200),
  description: optionalText(2000),
  responsibleUserId: z.string(),
});
export type EditProjectForm = z.infer<typeof editProjectSchema>;

export const statusSchema = z.object({
  status: z.string().min(1, 'Выберите статус'),
});
export type StatusForm = z.infer<typeof statusSchema>;

/** Уровень пустой — «Не определена»; комментарий имеет смысл только с уровнем. */
export const complexitySchema = z.object({
  complexityLevelId: z.string(),
  comment: optionalText(2000),
});
export type ComplexityForm = z.infer<typeof complexitySchema>;
export const complexityBody = (values: ComplexityForm) => ({
  complexityLevelId: values.complexityLevelId || null,
  comment: values.complexityLevelId ? orNull(values.comment) : null,
});

/** Ручной запуск: окончание нужно, только если в договоре нет срока. */
export const launchSchema = z
  .object({ startsOn: z.string(), endsOn: z.string() })
  .refine(
    ({ startsOn, endsOn }) => !startsOn || !endsOn || startsOn <= endsOn,
    { path: ['endsOn'], error: 'Окончание не раньше начала' },
  );
export type LaunchForm = z.infer<typeof launchSchema>;

/** Доля участия AdWave: больше 0 и не выше 100, до четырёх знаков, без округления. */
const SHARE = /^(?:\d{1,2}(?:\.\d{1,4})?|100(?:\.0{1,4})?)$/;
export const isShare = (value: string) =>
  SHARE.test(toDecimal(value)) && compare(toDecimal(value), '0') > 0;
const SHARE_ERROR = 'Доля: больше 0 и не выше 100, до 4 знаков';

/** Назначение участника: роль и человек из подбора; начало — по умолчанию сегодня. */
export const assignSchema = z.object({
  projectRoleId: z.string().min(1, 'Выберите роль'),
  employeeId: z.string().min(1, 'Выберите специалиста'),
  validFrom: z.string(),
  /** Пусто — 100 % */
  sharePercent: z
    .string()
    .refine((v) => v.trim() === '' || isShare(v), SHARE_ERROR),
});
export type AssignForm = z.infer<typeof assignSchema>;

/** Замена: причина обязательна, она видна в истории команды. */
export const replaceSchema = z.object({
  projectRoleId: z.string().min(1, 'Выберите роль'),
  employeeId: z.string().min(1, 'Выберите специалиста'),
  comment: requiredText(1000),
  /** Остаток плана по позициям; пусто — позиция не передаётся */
  handover: z.array(
    z.object({
      scopeItemId: z.string(),
      name: z.string(),
      plannedVolume: optional(positiveDecimal(9, 3)),
    }),
  ),
});
/** Остаток мог измениться, пока форму заполняли: сверяем со свежими объёмами. */
export const replaceSchemaFor = (
  availableOf: (scopeItemId: string) => string,
) =>
  replaceSchema.superRefine(({ handover }, ctx) => {
    handover.forEach(({ scopeItemId, plannedVolume }, index) => {
      const available = availableOf(scopeItemId);
      if (plannedVolume && compare(toDecimal(plannedVolume), available) > 0)
        ctx.addIssue({
          code: 'custom',
          path: ['handover', index, 'plannedVolume'],
          message: `Свободно только ${formatQuantity(available)}`,
        });
    });
  });
export type ReplaceForm = z.infer<typeof replaceSchema>;
export const handoverBody = ({ handover }: ReplaceForm) => {
  const items = handover
    .filter(({ plannedVolume }) => plannedVolume.trim())
    .map(({ scopeItemId, plannedVolume }) => ({
      scopeItemId,
      plannedVolume: toDecimal(plannedVolume),
    }));
  return items.length > 0 ? { handover: items } : {};
};

/** Передача проекта AdWave: с даты, вся доля или часть; причина видна в истории. */
export const transferSchema = z.object({
  projectRoleId: z.string(),
  employeeId: z.string().min(1, 'Выберите специалиста'),
  validFrom: z.string().min(1, 'Укажите дату'),
  sharePercent: z.string().refine(isShare, SHARE_ERROR),
  comment: requiredText(1000),
});
export type TransferForm = z.infer<typeof transferSchema>;

export const endSchema = z.object({
  reason: z.enum(['REMOVED', 'COMPLETED']),
  endsOn: z.string(),
  comment: optionalText(1000),
});
export type EndForm = z.infer<typeof endSchema>;
/** В форме — последний день участия; в API `endsOn` — первый день без участника. */
export const endBody = (values: EndForm) => ({
  reason: values.reason,
  ...(values.endsOn ? { endsOn: addDays(values.endsOn, 1) } : {}),
  comment: orNull(values.comment),
});

/**
 * Условия оплаты участника: выбрать из имеющихся (пусто — «Не согласована») или завести
 * индивидуальную ставку назначения. Основание обязательно в обоих случаях.
 */
export const paymentTermSchemaFrom = (earliest: string) =>
  z
    .object({
      mode: z.enum(['pick', 'individual']),
      validFrom: z
        .string()
        .min(1, 'Укажите дату')
        .refine(
          (day) => !day || day >= earliest,
          `Не раньше последней смены условий: ${formatDate(earliest)}`,
        ),
      paymentTermId: z.string(),
      scheme: z.enum(['FIXED', 'PER_PROJECT', 'MANUAL']),
      ...payRulesShape,
      amount: z.string(),
      comment: optionalText(500),
      reason: requiredText(1000),
    })
    .superRefine((values, ctx) => {
      if (values.mode !== 'individual') return;
      if (values.scheme === 'MANUAL') {
        if (!values.comment.trim())
          ctx.addIssue({
            code: 'custom',
            path: ['comment'],
            message: 'Опишите, как считается ставка',
          });
        return;
      }
      if (!money().safeParse(values.amount).success || !values.amount.trim())
        ctx.addIssue({
          code: 'custom',
          path: ['amount'],
          message: 'Сумма: число, до 2 знаков после точки',
        });
    });
export type PaymentTermForm = z.infer<ReturnType<typeof paymentTermSchemaFrom>>;

/** Тело создания индивидуальной ставки: с даты смены, чтобы её можно было выбрать. */
export const individualTermBody = (
  values: PaymentTermForm,
  assignmentId: string,
) => {
  const amount = toDecimal(values.amount);
  return {
    assignmentId,
    validFrom: values.validFrom,
    scheme: values.scheme,
    reason: values.reason.trim(),
    ...(values.scheme === 'FIXED' ? { fixedAmount: amount } : {}),
    ...(values.scheme === 'PER_PROJECT' ? { perProjectAmount: amount } : {}),
    ...(values.scheme === 'MANUAL' ? { comment: values.comment.trim() } : {}),
    // У оклада нет ни периода ставки, ни процента
    ...(hasRate(values.scheme) ? payRulesBody(values) : {}),
  };
};

/** Процент для оплаты за период; пустой источник — «как в условиях оплаты». */
export const payPercentSchema = z
  .object({
    source: z.enum([
      '',
      'NOT_APPLIED',
      'PLAN_COMPLETION',
      'VOLUME_SHARE',
      'MANUAL',
    ]),
    percent: z.string(),
    reason: requiredText(1000),
  })
  .refine(
    ({ source, percent }) =>
      source !== 'MANUAL' || /^\d{1,3}(\.\d{1,4})?$/.test(toDecimal(percent)),
    { path: ['percent'], error: 'Процент: число от 0 до 999, до 4 знаков' },
  );
export type PayPercentForm = z.infer<typeof payPercentSchema>;
export const payPercentBody = (values: PayPercentForm) => ({
  source: values.source || null,
  percent: values.source === 'MANUAL' ? toDecimal(values.percent) : null,
  reason: values.reason.trim(),
});
