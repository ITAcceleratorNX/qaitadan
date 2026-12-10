import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import type { TaskSubmissionResponse } from '../../../shared/api/schema';
import { formatQuantity } from '../../../shared/lib/format';
import { orNull } from '../../../shared/lib/schema';
import { Modal } from '../../../shared/ui/Modal';
import { Form, FormActions, TextAreaField } from '../../../shared/ui/form';
import { acceptSchema, type AcceptForm } from '../schema';

/**
 * Приёмка (ADR-28 D4): принимается последняя сданная версия и её количество. Принятое
 * становится фактом плана и основанием начисления, поэтому версия видна до решения.
 */
export function AcceptModal({
  latest,
  unit,
  onAccept,
  onClose,
}: {
  latest: TaskSubmissionResponse | undefined;
  unit: string;
  onAccept: (comment: string | null) => Promise<unknown>;
  onClose: () => void;
}) {
  const form = useForm<AcceptForm>({
    resolver: zodResolver(acceptSchema),
    defaultValues: { comment: '' },
  });
  return (
    <Modal title="Принять работу" onClose={onClose}>
      {latest && (
        <p className="hint">
          Версия {latest.seqNo}
          {latest.quantity !== '0' &&
            `: ${formatQuantity(latest.quantity)} ${unit}`}
          . После приёмки она войдёт в факт плана, изменить её будет нельзя.
        </p>
      )}
      <Form
        form={form}
        onSubmit={async ({ comment }) => {
          await onAccept(orNull(comment));
          onClose();
        }}
      >
        <TextAreaField
          control={form.control}
          name="comment"
          label="Комментарий"
          maxLength={2000}
        />
        <FormActions onCancel={onClose} submitLabel="Принять" />
      </Form>
    </Modal>
  );
}
