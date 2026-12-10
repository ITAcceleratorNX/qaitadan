import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Modal } from '../../../shared/ui/Modal';
import {
  CheckboxField,
  DateField,
  FieldRow,
  Form,
  FormActions,
  TextField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { eventsApi, type CalendarEvent } from '../../calendar/api';
import {
  scheduleBody,
  scheduleDefaults,
  scheduleSchema,
  type ScheduleForm,
} from '../../calendar/schema';
import type { Task } from '../api';

const shootSchema = scheduleSchema.and(
  z.object({ assignerApproves: z.boolean() }),
);
type ShootForm = ScheduleForm & { assignerApproves: boolean };

/** Назначить или перенести выезд задачи (ADR-28 D7). */
export function ShootModal({
  task,
  shoot,
  onClose,
  onSaved,
}: {
  task: Task;
  shoot: CalendarEvent | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const toast = useToast();
  const form = useForm<ShootForm>({
    resolver: zodResolver(shootSchema),
    defaultValues: {
      ...scheduleDefaults(shoot ?? undefined),
      ...(shoot ? {} : { title: `Выезд: ${task.title}`.slice(0, 300) }),
      assignerApproves: shoot?.approverUserId === task.assignerUserId,
    },
  });
  const allDay = useWatch({ control: form.control, name: 'allDay' });
  const save = useMutation({
    mutationFn: (values: ShootForm) =>
      eventsApi.shoot(task.id, {
        ...scheduleBody(values),
        ...(shoot ? { version: shoot.version } : {}),
        ...(values.assignerApproves
          ? { approverUserId: task.assignerUserId }
          : {}),
      }),
    onSuccess: async () => {
      await onSaved();
      toast.success(shoot ? 'Выезд перенесён' : 'Выезд назначен');
      onClose();
    },
    onError: () => onSaved(),
  });
  return (
    <Modal
      title={shoot ? 'Перенести выезд' : 'Назначить выезд'}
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
        <CheckboxField
          control={form.control}
          name="assignerApproves"
          label="Согласует постановщик задачи"
        />
        <p className="hint">
          Без отметки согласует SMM проекта. После переноса выезд нужно
          согласовать заново. Время — по Алматы.
        </p>
        <FormActions
          onCancel={onClose}
          submitLabel={shoot ? 'Перенести' : 'Назначить'}
        />
      </Form>
    </Modal>
  );
}
