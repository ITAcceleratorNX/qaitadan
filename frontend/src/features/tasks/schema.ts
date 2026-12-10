import { z } from 'zod';
import { compare, isDecimal } from '../../shared/lib/decimal';
import {
  optional,
  optionalText,
  orNull,
  positiveDecimal,
  requiredText,
  toDecimal,
} from '../../shared/lib/schema';

/**
 * Формы задачника. Те же правила проверяет сервер (ADR-28): здесь — чтобы подсказать
 * сразу и не терять введённое.
 */

const volume = optional(positiveDecimal(12, 3));

/** Срок — дата и время в часовом поясе браузера; в API уходит моментом ISO. */
export const toInstant = (local: string) =>
  local ? new Date(local).toISOString() : null;
export const toLocal = (instant: string | null) => {
  if (!instant) return '';
  const d = new Date(instant);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const createTaskSchema = z
  .object({
    projectId: z.string().min(1, 'Выберите проект'),
    assigneeEmployeeId: z.string().min(1, 'Выберите исполнителя'),
    /** Позиция распределения исполнителя; пусто — общая задача без объёма */
    allocation: z.string(),
    title: requiredText(300),
    description: optionalText(4000),
    dueAt: z.string(),
    plannedVolume: volume,
    /** Свободно у исполнителя по выбранной позиции — для подсказки */
    available: z.string(),
  })
  .superRefine((values, ctx) => {
    if (!values.allocation) return;
    if (!values.plannedVolume) {
      ctx.addIssue({
        code: 'custom',
        path: ['plannedVolume'],
        message: 'Укажите объём задачи',
      });
      return;
    }
    const planned = toDecimal(values.plannedVolume);
    if (
      isDecimal(planned) &&
      values.available &&
      compare(planned, values.available) > 0
    )
      ctx.addIssue({
        code: 'custom',
        path: ['plannedVolume'],
        message: `Свободно только ${values.available}`,
      });
  });
export type CreateTaskForm = z.infer<typeof createTaskSchema>;

export const editTaskSchema = z.object({
  title: requiredText(300),
  description: optionalText(4000),
  dueAt: z.string(),
  plannedVolume: volume,
});
export type EditTaskForm = z.infer<typeof editTaskSchema>;

const HTTPS = /^https:\/\/\S+$/;
/** Ссылки — по одной в строке, только https. */
export const parseLinks = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const submitSchema = z
  .object({
    result: optionalText(4000),
    links: z.string(),
    quantity: z.string(),
    /** Длительность каждой штуки в секундах, если единица её требует */
    durations: z.array(z.object({ seconds: z.string() })),
    /** Количество обязательно, если у задачи есть единица работ */
    needsQuantity: z.boolean(),
    tracksDuration: z.boolean(),
    /** План учитываемой задачи: сдать больше нельзя; пусто — без ограничения */
    planned: z.string(),
    /** Выбраны файлы: они тоже считаются результатом */
    hasFiles: z.boolean(),
    /** Сдача постановщиком за исполнителя без учётной записи: основание обязательно */
    onBehalf: z.boolean(),
    onBehalfReason: z.string().max(2000, 'Не больше 2000 символов'),
  })
  .superRefine((values, ctx) => {
    const issue = (path: (string | number)[], message: string) => {
      ctx.addIssue({ code: 'custom', path, message });
    };
    if (values.onBehalf && !values.onBehalfReason.trim())
      issue(['onBehalfReason'], 'Укажите, почему сдаёте за исполнителя');
    const links = parseLinks(values.links);
    if (links.length > 20) issue(['links'], 'Не больше 20 ссылок');
    if (links.some((link) => !HTTPS.test(link)))
      issue(['links'], 'Каждая ссылка начинается с https://');
    if (!values.result.trim() && links.length === 0 && !values.hasFiles)
      issue(['result'], 'Опишите результат, добавьте ссылку или файл');
    if (!values.needsQuantity) return;
    const quantity = toDecimal(values.quantity);
    if (!isDecimal(quantity) || compare(quantity, '0') <= 0) {
      issue(['quantity'], 'Укажите сданное количество');
      return;
    }
    if (values.planned && compare(quantity, values.planned) > 0) {
      issue(['quantity'], `Не больше плана задачи: ${values.planned}`);
      return;
    }
    if (!values.tracksDuration) return;
    if (!/^\d+$/.test(quantity)) {
      issue(['quantity'], 'Для этой единицы — целое количество');
      return;
    }
    values.durations.forEach(({ seconds }, index) => {
      if (
        !/^\d{1,5}$/.test(seconds) ||
        compare(seconds, '1') < 0 ||
        compare(seconds, '86400') > 0
      )
        issue(
          ['durations', index, 'seconds'],
          'Секунды: целое число от 1 до 86400',
        );
    });
  });
export type SubmitForm = z.infer<typeof submitSchema>;

export const reasonSchema = z.object({ text: requiredText(2000) });
export type ReasonForm = z.infer<typeof reasonSchema>;

export const acceptSchema = z.object({ comment: optionalText(2000) });
export type AcceptForm = z.infer<typeof acceptSchema>;

export const commentSchema = z.object({ body: requiredText(4000) });
export type CommentForm = z.infer<typeof commentSchema>;

export const reassignSchema = z.object({
  assigneeEmployeeId: z.string().min(1, 'Выберите исполнителя'),
  reason: requiredText(2000),
});
export type ReassignForm = z.infer<typeof reassignSchema>;

export { orNull };
