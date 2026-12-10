import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Modal } from '../../../shared/ui/Modal';
import { Form, FormActions, TextAreaField } from '../../../shared/ui/form';
import { reasonSchema, type ReasonForm } from '../schema';

/**
 * Действие с обязательным текстом: возврат на доработку (что исправить) или отмена
 * (почему). При ошибке введённый текст остаётся в форме.
 */
export function ReasonModal({
  title,
  label,
  hint,
  submitLabel,
  danger = false,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  hint?: string;
  submitLabel: string;
  danger?: boolean;
  onSubmit: (text: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const form = useForm<ReasonForm>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { text: '' },
  });
  return (
    <Modal title={title} onClose={onClose}>
      {hint && <p className="hint">{hint}</p>}
      <Form
        form={form}
        onSubmit={async ({ text }) => {
          await onSubmit(text.trim());
          onClose();
        }}
      >
        <TextAreaField
          control={form.control}
          name="text"
          label={label}
          required
          maxLength={2000}
        />
        <FormActions
          onCancel={onClose}
          submitLabel={submitLabel}
          danger={danger}
        />
      </Form>
    </Modal>
  );
}
