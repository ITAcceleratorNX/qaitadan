import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { requiredText } from '../../shared/lib/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, TextAreaField } from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { eventsApi, type CalendarEvent } from './api';
import { useRefreshEvents } from './useRefreshEvents';

const cancelSchema = z.object({ reason: requiredText(2000) });
type CancelForm = z.infer<typeof cancelSchema>;

/** Отмена с причиной: событие остаётся в истории, пункт проекта снова ждёт даты. */
export function CancelModal({
  event,
  onClose,
}: {
  event: CalendarEvent;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshEvents();
  const form = useForm<CancelForm>({
    resolver: zodResolver(cancelSchema),
    defaultValues: { reason: '' },
  });
  const save = useMutation({
    mutationFn: ({ reason }: CancelForm) =>
      eventsApi.cancel(event.id, event.version, reason.trim()),
    onSuccess: async () => {
      await refresh();
      toast.success('Стратсессия отменена');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title="Отменить стратсессию" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextAreaField
          control={form.control}
          name="reason"
          label="Причина"
          required
          maxLength={2000}
        />
        <FormActions onCancel={onClose} submitLabel="Отменить событие" danger />
      </Form>
    </Modal>
  );
}
