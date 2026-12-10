import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../../shared/ui/Modal';
import { Form, FormActions, TextAreaField } from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { replaceSchema, type ReplaceForm } from '../schema';
import { teamApi, type TeamRow } from '../teamApi';
import { CandidatePicker } from './CandidatePicker';
import { useRefreshTeam } from './useRefreshTeam';

/** Замена: прежнее назначение закрывается с причиной и остаётся в истории. */
export function ReplaceModal({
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
  const form = useForm<ReplaceForm>({
    resolver: zodResolver(replaceSchema),
    defaultValues: {
      projectRoleId: row.projectRoleId,
      employeeId: '',
      comment: '',
    },
  });
  const save = useMutation({
    mutationFn: (values: ReplaceForm) =>
      teamApi.replace(row.id, target, {
        version: row.version,
        employeeId: values.employeeId,
        projectRoleId: values.projectRoleId,
        comment: values.comment.trim(),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Участник заменён');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title={`Заменить: ${row.employeeName}`} onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <CandidatePicker
          control={form.control}
          projectId={row.projectId ?? ''}
          target={target}
          exclude={row.employeeId}
        />
        <TextAreaField
          control={form.control}
          name="comment"
          label="Причина замены"
          required
          maxLength={1000}
        />
        <FormActions onCancel={onClose} submitLabel="Заменить" />
      </Form>
    </Modal>
  );
}
