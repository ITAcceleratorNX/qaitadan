import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, TextAreaField } from '../../shared/ui/form';
import { reasonSchema, type ReasonForm } from './schema';

/** Действие с обязательной причиной: она попадает в журнал. */
export function ReasonModal({
  title,
  hint,
  submitLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  hint: string;
  submitLabel: string;
  onSubmit: (reason: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const form = useForm<ReasonForm>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: '' },
  });
  return (
    <Modal title={title} onClose={onClose}>
      <p className="hint">{hint}</p>
      <Form
        form={form}
        onSubmit={async ({ reason }) => {
          await onSubmit(reason.trim());
          onClose();
        }}
      >
        <TextAreaField
          control={form.control}
          name="reason"
          label="Причина"
          required
          maxLength={1000}
        />
        <FormActions onCancel={onClose} submitLabel={submitLabel} />
      </Form>
    </Modal>
  );
}
