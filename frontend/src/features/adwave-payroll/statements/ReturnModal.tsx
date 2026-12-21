import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Modal } from '../../../shared/ui/Modal';
import { Form, FormActions, TextAreaField } from '../../../shared/ui/form';

const schema = z.object({
  reason: z.string().trim().min(1, 'Укажите, что исправить').max(1000),
});
type Values = z.infer<typeof schema>;

/**
 * Возврат ведомости на доработку (ТЗ 2.3–2.4 §2): комментарий обязателен. При ошибке или
 * конфликте версии введённая причина остаётся в поле.
 */
export function ReturnModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { reason: '' },
  });
  return (
    <Modal title="Вернуть ведомость на доработку" onClose={onClose}>
      <Form
        form={form}
        onSubmit={async (values) => {
          await onSubmit(values.reason);
          onClose();
        }}
      >
        <TextAreaField
          control={form.control}
          name="reason"
          label="Что исправить"
          required
          maxLength={1000}
        />
        <p className="hint">
          Исправьте источник в расчёте, пересчитайте месяц и сформируйте новую
          версию ведомости.
        </p>
        <FormActions onCancel={onClose} submitLabel="Вернуть на доработку" />
      </Form>
    </Modal>
  );
}
