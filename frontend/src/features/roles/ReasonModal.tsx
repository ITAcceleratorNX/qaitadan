import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, TextField } from '../../shared/ui/form';
import { reasonSchema, type ReasonValues } from './schema';

/** Архив и восстановление роли: основание обязательно и попадёт в журнал доступов. */
export function ReasonModal({
  title,
  message,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: (reason: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const form = useForm<ReasonValues>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: '' },
  });
  return (
    <Modal title={title} onClose={onClose}>
      <p className="hint">{message}</p>
      <Form form={form} onSubmit={({ reason }) => onConfirm(reason)}>
        <TextField
          control={form.control}
          name="reason"
          label="Основание (попадёт в журнал доступов)"
          required
          maxLength={500}
        />
        <FormActions
          onCancel={onClose}
          submitLabel={confirmLabel}
          danger={danger}
        />
      </Form>
    </Modal>
  );
}
