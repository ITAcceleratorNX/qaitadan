import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { formatDate } from '../../shared/lib/format';
import { requiredText } from '../../shared/lib/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, TextAreaField } from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { profileApi, type Profile } from './api';

const schema = z.object({ reason: requiredText(1000) });
type ActivateForm = z.infer<typeof schema>;

/** Публикация черновика: прежняя версия закончится накануне и уйдёт в историю. */
export function ActivateModal({
  draft,
  onClose,
}: {
  draft: Profile;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<ActivateForm>({
    resolver: zodResolver(schema),
    defaultValues: { reason: '' },
  });
  const activate = useMutation({
    mutationFn: ({ reason }: ActivateForm) =>
      profileApi.activate(draft.id, reason.trim()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: profileApi.key });
      toast.success('Профиль активирован');
      onClose();
    },
  });
  return (
    <Modal title="Активировать профиль?" onClose={onClose}>
      <p className="hint">
        С {formatDate(draft.effectiveFrom)} действуют значения черновика.
        Текущая версия закончится накануне и останется в истории. Отменить
        активацию нельзя — только выпустить следующую версию.
      </p>
      <Form form={form} onSubmit={activate.mutateAsync}>
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание активации"
          required
          maxLength={1000}
        />
        <FormActions onCancel={onClose} submitLabel="Активировать" />
      </Form>
    </Modal>
  );
}
