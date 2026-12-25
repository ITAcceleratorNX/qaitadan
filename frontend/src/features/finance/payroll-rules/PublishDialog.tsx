import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { requiredText } from '../../../shared/lib/schema';
import { Form, FormActions, TextAreaField } from '../../../shared/ui/form';
import { Modal } from '../../../shared/ui/Modal';
import { useToast } from '../../../shared/ui/Toast';
import { formatMonth } from '../../accruals/format';
import { payrollRulesApi, type RulesVersion } from './api';

const schema = z.object({ reason: requiredText(1000) });
type PublishForm = z.infer<typeof schema>;

/** Публикация черновика: заменяет версии с его месяца и позже, прошлое не трогает. */
export function PublishDialog({
  draft,
  onClose,
}: {
  draft: RulesVersion;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const form = useForm<PublishForm>({
    resolver: zodResolver(schema),
    defaultValues: { reason: draft.reason },
  });
  const publish = useMutation({
    mutationFn: ({ reason }: PublishForm) =>
      payrollRulesApi.publish(draft.id, {
        version: draft.version,
        reason,
        idempotencyKey,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: payrollRulesApi.key });
      toast.success('Правила опубликованы');
      onClose();
    },
  });
  return (
    <Modal title="Опубликовать правила зарплаты?" onClose={onClose}>
      <p className="hint">
        Правила черновика начнут действовать с месяца «
        {formatMonth(draft.effectiveMonth)}». Версии с этого месяца и позже
        уйдут в архив, более ранние месяцы не изменятся. Отменить публикацию
        нельзя — только выпустить следующую версию.
      </p>
      <Form form={form} onSubmit={publish.mutateAsync}>
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание публикации"
          required
          maxLength={1000}
        />
        <FormActions onCancel={onClose} submitLabel="Опубликовать" />
      </Form>
    </Modal>
  );
}
