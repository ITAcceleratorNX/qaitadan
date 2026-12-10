import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../../shared/ui/Modal';
import {
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { complexityLevelsQuery, projectsApi, type Project } from '../api';
import {
  complexityBody,
  complexitySchema,
  type ComplexityForm,
} from '../schema';
import { useRefreshProjects } from '../useRefreshProjects';

/** Оценка сложности по шкале направления; прежние оценки остаются в журнале. */
export function ComplexityModal({
  project,
  onClose,
}: {
  project: Project;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshProjects();
  const { data: levels = [] } = useQuery(
    complexityLevelsQuery(project.directionId ?? ''),
  );
  const form = useForm<ComplexityForm>({
    resolver: zodResolver(complexitySchema),
    defaultValues: {
      complexityLevelId: project.complexity?.levelId ?? '',
      comment: project.complexity?.comment ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (values: ComplexityForm) => {
      const body = complexityBody(values);
      return projectsApi.complexity(
        project.id,
        project.version ?? 0,
        body.complexityLevelId,
        body.comment,
      );
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Сложность сохранена');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title="Сложность проекта" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="complexityLevelId"
          label="Уровень"
          placeholder="Не определена"
          options={[
            { value: '', label: 'Не определена' },
            ...levels.map(({ id, name, criteria }) => ({
              value: id,
              label: criteria ? `${name} — ${criteria}` : name,
            })),
          ]}
        />
        <TextAreaField
          control={form.control}
          name="comment"
          label="Комментарий"
          maxLength={2000}
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить" />
      </Form>
    </Modal>
  );
}
