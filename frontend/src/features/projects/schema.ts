import { z } from 'zod';
import { optionalText, orNull, requiredText } from '../../shared/lib/schema';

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
