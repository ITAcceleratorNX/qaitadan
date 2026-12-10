import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import type { LaunchQueueItemResponse } from '../../../shared/api/schema';
import { Modal } from '../../../shared/ui/Modal';
import {
  DateField,
  FieldRow,
  Form,
  FormActions,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { projectsApi } from '../api';
import { launchSchema, type LaunchForm } from '../schema';
import { useRefreshProjects } from '../useRefreshProjects';
import { problemText } from '../launchProblems';

/**
 * Повтор запуска после исправления договора. Дату начала и окончания можно задать здесь,
 * если в договоре их нет; позиции и единицы исправляются только в договоре.
 */
export function LaunchModal({
  item,
  onClose,
}: {
  item: LaunchQueueItemResponse;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshProjects();
  const navigate = useNavigate();
  const form = useForm<LaunchForm>({
    resolver: zodResolver(launchSchema),
    defaultValues: { startsOn: '', endsOn: '' },
  });
  const save = useMutation({
    mutationFn: (values: LaunchForm) =>
      projectsApi.launch(item.dealId, {
        ...(values.startsOn ? { startsOn: values.startsOn } : {}),
        ...(values.endsOn ? { endsOn: values.endsOn } : {}),
      }),
    onSuccess: async (project) => {
      await refresh();
      toast.success('Проект запущен');
      onClose();
      void navigate(`/projects/list/${project.id}`);
    },
    onError: () => refresh(),
  });
  return (
    <Modal title={`Запустить проект: ${item.dealTitle}`} onClose={onClose}>
      {item.problems.length > 0 && (
        <ul className="hint">
          {item.problems.map((problem) => (
            <li key={`${problem.code}-${problem.itemId ?? ''}`}>
              {problemText(problem.code)}
            </li>
          ))}
        </ul>
      )}
      <Form form={form} onSubmit={save.mutateAsync}>
        <FieldRow>
          <DateField control={form.control} name="startsOn" label="Начало" />
          <DateField control={form.control} name="endsOn" label="Окончание" />
        </FieldRow>
        <FormActions onCancel={onClose} submitLabel="Запустить" />
      </Form>
    </Modal>
  );
}
