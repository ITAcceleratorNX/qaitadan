import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { formatQuantity } from '../../../shared/lib/format';
import { Modal } from '../../../shared/ui/Modal';
import {
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import type {
  TaskOptionAllocationResponse,
  TaskOptionResponse,
} from '../../../shared/api/schema';
import { taskOptionsKey, tasksApi, type Task } from '../api';

type Candidate = {
  option: TaskOptionResponse;
  allocation: TaskOptionAllocationResponse | undefined;
};
import { reassignSchema, type ReassignForm } from '../schema';
import { isCounted } from '../statuses';
import { useRefreshTasks } from '../useRefreshTasks';

/**
 * Замена исполнителя: та же задача возвращается в «Назначена». У учитываемой задачи
 * новому исполнителю нужна та же позиция объёма со свободным остатком.
 */
export function ReassignModal({
  task,
  onClose,
}: {
  task: Task & { projectId: string };
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTasks();
  const counted = isCounted(task);
  const options = useQuery({
    queryKey: taskOptionsKey(task.projectId),
    queryFn: ({ signal }) => tasksApi.options(task.projectId, signal),
  });
  const candidates = (options.data ?? [])
    .filter((o) => o.employeeId !== task.assigneeEmployeeId)
    .flatMap((o): Candidate[] => {
      if (!counted) return [{ option: o, allocation: undefined }];
      const allocation = o.allocations.find(
        (a) => a.scopeItemId === task.scopeItemId,
      );
      return allocation ? [{ option: o, allocation }] : [];
    });
  const form = useForm<ReassignForm>({
    resolver: zodResolver(reassignSchema),
    defaultValues: { assigneeEmployeeId: '', reason: '' },
  });
  const save = useMutation({
    mutationFn: (values: ReassignForm) => {
      const chosen = candidates.find(
        (c) => c.option.employeeId === values.assigneeEmployeeId,
      );
      return tasksApi.reassign(task.id, {
        version: task.version,
        assigneeEmployeeId: values.assigneeEmployeeId,
        assignmentId: chosen?.allocation?.assignmentId ?? null,
        reason: values.reason.trim(),
      });
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Исполнитель заменён');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title="Заменить исполнителя" onClose={onClose}>
      <p className="hint">
        Задача вернётся в статус «Назначена». История и сданные версии
        сохранятся.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="assigneeEmployeeId"
          label="Новый исполнитель"
          required
          placeholder={options.isPending ? 'Загрузка…' : 'Выберите исполнителя'}
          options={candidates.map(({ option, allocation }) => ({
            value: option.employeeId,
            label: allocation
              ? `${option.fullName}: свободно ${formatQuantity(allocation.available)}`
              : option.fullName,
          }))}
        />
        <TextAreaField
          control={form.control}
          name="reason"
          label="Причина"
          required
          maxLength={2000}
        />
        <FormActions onCancel={onClose} submitLabel="Заменить" />
      </Form>
    </Modal>
  );
}
