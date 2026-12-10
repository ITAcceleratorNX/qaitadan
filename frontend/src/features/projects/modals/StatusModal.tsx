import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../../shared/ui/Modal';
import { Form, FormActions, SelectField } from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { useReferences } from '../../references/ReferencesContext';
import { projectsApi, type Project, type ProjectStatus } from '../api';
import { statusSchema, type StatusForm } from '../schema';
import { nextStatuses } from '../statuses';
import { useRefreshProjects } from '../useRefreshProjects';

/**
 * Ручная смена статуса (решение ПМ В4: в работу — вручную). Чего не хватает для перехода,
 * объясняет сервер; сообщение остаётся над кнопками.
 */
export function StatusModal({
  project,
  onClose,
}: {
  project: Project;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshProjects();
  const { label } = useReferences();
  const form = useForm<StatusForm>({
    resolver: zodResolver(statusSchema),
    defaultValues: { status: '' },
  });
  const save = useMutation({
    mutationFn: (values: StatusForm) =>
      projectsApi.status(
        project.id,
        project.version ?? 0,
        values.status as ProjectStatus,
      ),
    onSuccess: async () => {
      await refresh();
      toast.success('Статус изменён');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title="Статус проекта" onClose={onClose}>
      <p className="hint">
        Сейчас: {label('projectStatus', project.status ?? '')}. «Завершён» и
        «Расторгнут» — окончательные статусы.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="status"
          label="Новый статус"
          required
          options={nextStatuses(project).map((status) => ({
            value: status,
            label: label('projectStatus', status),
          }))}
        />
        <FormActions onCancel={onClose} submitLabel="Изменить статус" />
      </Form>
    </Modal>
  );
}
