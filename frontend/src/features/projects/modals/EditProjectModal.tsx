import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { orNull } from '../../../shared/lib/schema';
import { Modal } from '../../../shared/ui/Modal';
import {
  Form,
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { PROJECTS_KEY, projectsApi, type Project } from '../api';
import { editProjectSchema, type EditProjectForm } from '../schema';
import { useRefreshProjects } from '../useRefreshProjects';

/**
 * Название, описание и ответственный. Выбрать можно только тех, кого примет сервер:
 * держателя роли ответственного в направлении проекта.
 */
export function EditProjectModal({
  project,
  onClose,
}: {
  project: Project;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshProjects();
  const { data: candidates = [], isSuccess } = useQuery({
    queryKey: [...PROJECTS_KEY, 'responsible-candidates', project.id],
    queryFn: ({ signal }) =>
      projectsApi.responsibleCandidates(project.id, signal),
  });
  const form = useForm<EditProjectForm>({
    resolver: zodResolver(editProjectSchema),
    defaultValues: {
      name: project.name,
      description: project.description ?? '',
      responsibleUserId: project.responsibleUserId ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (values: EditProjectForm) =>
      projectsApi.update(project.id, {
        version: project.version ?? 0,
        name: values.name.trim(),
        description: orNull(values.description),
        // Снять ответственного нельзя: пустой выбор не отправляется
        ...(values.responsibleUserId
          ? { responsibleUserId: values.responsibleUserId }
          : {}),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Проект сохранён');
      onClose();
    },
    onError: () => refresh(),
  });
  const options = candidates.map(({ id, fullName }) => ({
    value: id,
    label: fullName,
  }));
  if (
    project.responsibleUserId &&
    !options.some(({ value }) => value === project.responsibleUserId)
  )
    options.unshift({
      value: project.responsibleUserId,
      label: project.responsibleName ?? 'Текущий ответственный',
    });
  return (
    <Modal title="Изменить проект" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={form.control}
          name="name"
          label="Название"
          required
          maxLength={200}
        />
        <TextAreaField
          control={form.control}
          name="description"
          label="Описание"
          maxLength={2000}
        />
        <SelectField
          control={form.control}
          name="responsibleUserId"
          label="Ответственный"
          placeholder="Не назначен"
          options={options}
        />
        {isSuccess && candidates.length === 0 && (
          <p className="hint">
            Выбрать некого: ответственному нужна роль в CRM в направлении
            проекта, а его учётная запись должна быть связана с карточкой
            сотрудника. Связь задают в карточке сотрудника.
          </p>
        )}
        <FormActions onCancel={onClose} submitLabel="Сохранить" />
      </Form>
    </Modal>
  );
}
