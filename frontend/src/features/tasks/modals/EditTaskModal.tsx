import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { decimalOrNull, orNull } from '../../../shared/lib/schema';
import { Modal } from '../../../shared/ui/Modal';
import {
  DecimalField,
  Form,
  FormActions,
  TextAreaField,
  TextField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { tasksApi, type Task } from '../api';
import {
  editTaskSchema,
  toInstant,
  toLocal,
  type EditTaskForm,
} from '../schema';
import { isCounted } from '../statuses';
import { useRefreshTasks } from '../useRefreshTasks';

/**
 * Правка открытой задачи постановщиком. План учитываемой задачи меняет резерв: больше
 * свободного сервер не даст. Ответ 409 — карточку изменили, её данные перечитываются.
 */
export function EditTaskModal({
  task,
  onClose,
}: {
  task: Task;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTasks();
  const counted = isCounted(task);
  const form = useForm<EditTaskForm>({
    resolver: zodResolver(editTaskSchema),
    defaultValues: {
      title: task.title,
      description: task.description ?? '',
      dueAt: toLocal(task.dueAt),
      plannedVolume: task.plannedVolume ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (values: EditTaskForm) =>
      tasksApi.edit(task.id, {
        version: task.version,
        title: values.title.trim(),
        description: orNull(values.description),
        dueAt: toInstant(values.dueAt),
        ...(counted && { plannedVolume: decimalOrNull(values.plannedVolume) }),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Задача изменена');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title="Изменить задачу" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={form.control}
          name="title"
          label="Название"
          required
          maxLength={300}
        />
        <TextAreaField
          control={form.control}
          name="description"
          label="Описание"
          maxLength={4000}
        />
        <TextField
          control={form.control}
          name="dueAt"
          label="Срок"
          type="datetime-local"
        />
        {counted && (
          <DecimalField
            control={form.control}
            name="plannedVolume"
            label="Объём задачи"
            required
          />
        )}
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
