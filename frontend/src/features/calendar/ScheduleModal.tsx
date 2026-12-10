import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { Modal } from '../../shared/ui/Modal';
import {
  CheckboxField,
  DateField,
  FieldRow,
  Form,
  FormActions,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { eventsApi, type CalendarEvent } from './api';
import {
  scheduleBody,
  scheduleDefaults,
  scheduleSchema,
  type ScheduleForm,
} from './schema';
import { useRefreshEvents } from './useRefreshEvents';

/**
 * Предложить дату стратсессии проекта или перенести её. Перенос сбрасывает согласование.
 * Участников при создании подставляет сервер: организатор и согласующие (решение ПМ В5).
 */
export function ScheduleModal({
  projectId,
  event,
  onClose,
}: {
  /** Новое событие проекта */
  projectId?: string;
  /** Перенос существующего */
  event?: CalendarEvent;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshEvents();
  const form = useForm<ScheduleForm>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: scheduleDefaults(event),
  });
  const allDay = useWatch({ control: form.control, name: 'allDay' });
  const save = useMutation({
    mutationFn: (values: ScheduleForm) =>
      event
        ? eventsApi.schedule(event.id, {
            ...scheduleBody(values),
            version: event.version,
          })
        : eventsApi.create({
            ...scheduleBody(values),
            projectId: projectId ?? '',
          }),
    onSuccess: async () => {
      await refresh();
      toast.success(event ? 'Стратсессия перенесена' : 'Дата предложена');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal
      title={event ? 'Перенести стратсессию' : 'Назначить стратсессию'}
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={form.control}
          name="title"
          label="Название"
          required
          maxLength={300}
        />
        <CheckboxField control={form.control} name="allDay" label="Весь день" />
        {allDay ? (
          <FieldRow>
            <DateField
              control={form.control}
              name="startsOn"
              label="Первый день"
              required
            />
            <DateField
              control={form.control}
              name="endsOn"
              label="Последний день"
            />
          </FieldRow>
        ) : (
          <FieldRow>
            <TextField
              control={form.control}
              name="startsAt"
              label="Начало"
              type="datetime-local"
              required
            />
            <TextField
              control={form.control}
              name="endsAt"
              label="Окончание"
              type="datetime-local"
            />
          </FieldRow>
        )}
        <TextField
          control={form.control}
          name="locationOrUrl"
          label="Место или ссылка"
          maxLength={500}
        />
        {event ? (
          <p className="hint">После переноса дату нужно согласовать заново.</p>
        ) : (
          <p className="hint">
            Участники по умолчанию — вы и согласующие направления. Время — по
            Алматы.
          </p>
        )}
        <FormActions
          onCancel={onClose}
          submitLabel={event ? 'Перенести' : 'Предложить дату'}
        />
      </Form>
    </Modal>
  );
}
