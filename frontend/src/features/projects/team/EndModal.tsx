import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../../shared/ui/Modal';
import {
  DateField,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { endBody, endSchema, type EndForm } from '../schema';
import { teamApi, type TeamRow } from '../teamApi';
import { useRefreshTeam } from './useRefreshTeam';

/** Снять участника: назначение закрывается датой и причиной, история остаётся. */
export function EndModal({
  row,
  target,
  onClose,
}: {
  row: TeamRow;
  target: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const form = useForm<EndForm>({
    resolver: zodResolver(endSchema),
    defaultValues: { reason: 'REMOVED', endsOn: '', comment: '' },
  });
  const save = useMutation({
    mutationFn: (values: EndForm) =>
      teamApi.end(row.id, target, { version: row.version, ...endBody(values) }),
    onSuccess: async () => {
      await refresh();
      toast.success('Участник снят с проекта');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title={`Снять: ${row.employeeName}`} onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="reason"
          label="Основание"
          required
          options={[
            { value: 'REMOVED', label: 'Снят с проекта' },
            { value: 'COMPLETED', label: 'Работа завершена' },
          ]}
        />
        <DateField
          control={form.control}
          name="endsOn"
          label="Последний день"
        />
        <p className="hint">
          Последний день оплачивается. Без даты участник снимается сразу, и
          сегодняшний день не оплачивается.
        </p>
        <TextAreaField
          control={form.control}
          name="comment"
          label="Комментарий"
          maxLength={1000}
        />
        <FormActions onCancel={onClose} submitLabel="Снять" danger />
      </Form>
    </Modal>
  );
}
