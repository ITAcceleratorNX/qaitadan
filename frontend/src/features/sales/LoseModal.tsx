import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../shared/ui/Modal';
import {
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { dealsApi, lossReasonsQuery } from './api';
import { loseSchema, type LoseForm } from './schema';
import { useRefreshDeals, type DealModalProps } from './useRefreshDeals';

/** Отказ на 1.1–1.7: причина и комментарий обязательны, этап и автор сохраняются. */
export function LoseModal({ deal, onClose }: DealModalProps) {
  const toast = useToast();
  const refresh = useRefreshDeals();
  const { data: reasons = [] } = useQuery(lossReasonsQuery);
  const form = useForm<LoseForm>({
    resolver: zodResolver(loseSchema),
    defaultValues: { reasonId: '', comment: '' },
  });
  const save = useMutation({
    mutationFn: (values: LoseForm) =>
      dealsApi.lose(
        deal.id,
        deal.version ?? 0,
        values.reasonId,
        values.comment.trim(),
      ),
    onSuccess: async () => {
      await refresh();
      toast.success('Отказ зафиксирован');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title="Отказ по сделке" onClose={onClose}>
      <p className="hint">
        Восстановить сделку после отказа пока нельзя. Этап, дата и автор
        сохранятся в истории.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="reasonId"
          label="Причина"
          required
          options={reasons.map(({ id, name }) => ({ value: id, label: name }))}
        />
        <TextAreaField
          control={form.control}
          name="comment"
          label="Комментарий"
          required
          maxLength={2000}
        />
        <FormActions
          onCancel={onClose}
          submitLabel="Зафиксировать отказ"
          danger
        />
      </Form>
    </Modal>
  );
}
