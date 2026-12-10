import { z } from 'zod';
import { optionalText, orNull, requiredText } from '../../shared/lib/schema';
import type { CalendarEvent } from './api';
import { fromLocalInput, toLocalInput } from './days';

/**
 * Дата стратсессии: точное время или целые дни (ADR-27 D9). Окончание — не раньше начала;
 * остальное проверяет сервер.
 */
export const scheduleSchema = z
  .object({
    title: requiredText(300),
    allDay: z.boolean(),
    startsAt: z.string(),
    endsAt: z.string(),
    startsOn: z.string(),
    endsOn: z.string(),
    locationOrUrl: optionalText(500),
  })
  .superRefine((values, ctx) => {
    const issue = (path: string, message: string) => {
      ctx.addIssue({ code: 'custom', path: [path], message });
    };
    if (values.allDay) {
      if (!values.startsOn) issue('startsOn', 'Укажите первый день');
      else if (values.endsOn && values.endsOn < values.startsOn)
        issue('endsOn', 'Последний день раньше первого');
      return;
    }
    if (!values.startsAt) issue('startsAt', 'Укажите начало');
    else if (values.endsAt && values.endsAt <= values.startsAt)
      issue('endsAt', 'Окончание должно быть позже начала');
  });
export type ScheduleForm = z.infer<typeof scheduleSchema>;

export function scheduleDefaults(event?: CalendarEvent): ScheduleForm {
  if (!event)
    return {
      title: 'Стратсессия',
      allDay: false,
      startsAt: '',
      endsAt: '',
      startsOn: '',
      endsOn: '',
      locationOrUrl: '',
    };
  return {
    title: event.title,
    allDay: event.allDay,
    startsAt: event.allDay ? '' : toLocalInput(event.startsAt),
    endsAt: !event.allDay && event.endsAt ? toLocalInput(event.endsAt) : '',
    startsOn: event.startsOn ?? '',
    endsOn: event.endsOn ?? '',
    locationOrUrl: event.locationOrUrl ?? '',
  };
}

/** Тело запроса: один способ указания времени, второй не передаётся. */
export function scheduleBody(values: ScheduleForm) {
  const common = {
    title: values.title.trim(),
    locationOrUrl: orNull(values.locationOrUrl),
  };
  if (values.allDay)
    return {
      ...common,
      allDay: true,
      startsOn: values.startsOn,
      endsOn: values.endsOn || null,
    };
  return {
    ...common,
    allDay: false,
    startsAt: fromLocalInput(values.startsAt),
    endsAt: values.endsAt ? fromLocalInput(values.endsAt) : null,
  };
}
