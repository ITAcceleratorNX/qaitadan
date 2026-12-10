import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { formatQuantity } from '../../../shared/lib/format';
import { decimalOrNull, orNull } from '../../../shared/lib/schema';
import { Modal } from '../../../shared/ui/Modal';
import {
  DecimalField,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { projectsApi } from '../../projects/api';
import { useReferences } from '../../references/ReferencesContext';
import { taskOptionsKey, tasksApi } from '../api';
import { createTaskSchema, toInstant, type CreateTaskForm } from '../schema';
import { useRefreshTasks } from '../useRefreshTasks';

/** Проект, по которому ставится задача: объём берётся из его последнего периода. */
export type TaskProject = {
  id: string;
  name: string;
  latestPeriodId: string | null;
};

const CLOSED = ['COMPLETED', 'TERMINATED'];

/**
 * Постановка задачи (ADR-28 D1–D2). Позиция исполнителя с единицей работ делает задачу
 * учитываемой: её объём резервируется в персональном плане, и больше свободного
 * поставить нельзя. Без позиции — общая задача без объёма.
 */
export function CreateTaskModal({
  project,
  onClose,
  onCreated,
}: {
  /** Проект задан — выбирать его не нужно (вкладка проекта) */
  project?: TaskProject;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTasks();
  const { directionId, workUnits } = useReferences();
  const form = useForm<CreateTaskForm>({
    resolver: zodResolver(createTaskSchema),
    defaultValues: {
      projectId: project?.id ?? '',
      assigneeEmployeeId: '',
      allocation: '',
      title: '',
      description: '',
      dueAt: '',
      plannedVolume: '',
      available: '',
    },
  });
  const [projectId, assigneeId, allocationId] = useWatch({
    control: form.control,
    name: ['projectId', 'assigneeEmployeeId', 'allocation'],
  });
  const projects = useQuery({
    queryKey: ['projects', 'task-targets', directionId],
    queryFn: ({ signal }) =>
      projectsApi.list({ directionId }, { page: 1, limit: 100 }, signal),
    enabled: !project,
  });
  const targets: TaskProject[] = project
    ? [project]
    : (projects.data?.items ?? [])
        .filter((p) => !CLOSED.includes(p.status ?? ''))
        .map((p) => ({
          id: p.id,
          name: p.name ?? p.id,
          latestPeriodId: p.latestPeriod?.id ?? null,
        }));
  const target = targets.find((p) => p.id === projectId);
  const options = useQuery({
    queryKey: taskOptionsKey(projectId),
    queryFn: ({ signal }) => tasksApi.options(projectId, signal),
    enabled: Boolean(projectId),
  });
  const candidate = options.data?.find((o) => o.employeeId === assigneeId);
  const unit = (id: string | null) =>
    workUnits.find((u) => u.id === id)?.name ?? '';
  const allocationValue = (a: { assignmentId: string; scopeItemId: string }) =>
    `${a.assignmentId}:${a.scopeItemId}`;

  const save = useMutation({
    mutationFn: (values: CreateTaskForm) => {
      const allocation = candidate?.allocations.find(
        (a) => allocationValue(a) === values.allocation,
      );
      return tasksApi.create({
        title: values.title.trim(),
        description: orNull(values.description),
        projectId: values.projectId,
        assigneeEmployeeId: values.assigneeEmployeeId,
        dueAt: toInstant(values.dueAt),
        ...(allocation && {
          projectPeriodId: target?.latestPeriodId ?? null,
          scopeItemId: allocation.scopeItemId,
          assignmentId: allocation.assignmentId,
          plannedVolume: decimalOrNull(values.plannedVolume),
        }),
      });
    },
    onSuccess: async (task) => {
      await refresh();
      toast.success('Задача поставлена');
      onCreated?.(task.id);
      onClose();
    },
  });

  return (
    <Modal title="Новая задача" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        {!project && (
          <SelectField
            control={form.control}
            name="projectId"
            label="Проект"
            required
            options={targets.map((p) => ({ value: p.id, label: p.name }))}
            onSelect={() => {
              form.setValue('assigneeEmployeeId', '');
              form.setValue('allocation', '');
            }}
          />
        )}
        <SelectField
          control={form.control}
          name="assigneeEmployeeId"
          label="Исполнитель"
          required
          placeholder={projectId ? 'Выберите исполнителя' : 'Сначала проект'}
          options={(options.data ?? []).map((o) => ({
            value: o.employeeId,
            label: o.fullName,
          }))}
          onSelect={() => {
            form.setValue('allocation', '');
            form.setValue('available', '');
          }}
        />
        {candidate && candidate.allocations.length > 0 && (
          <SelectField
            control={form.control}
            name="allocation"
            label="Позиция объёма"
            placeholder="Без объёма — общая задача"
            options={[
              { value: '', label: 'Без объёма — общая задача' },
              ...candidate.allocations.map((a) => ({
                value: allocationValue(a),
                label: `${a.itemName}: свободно ${formatQuantity(a.available)} ${unit(a.workUnitId)}`,
              })),
            ]}
            onSelect={(value) => {
              const a = candidate.allocations.find(
                (row) => allocationValue(row) === value,
              );
              form.setValue('available', a?.available ?? '');
            }}
          />
        )}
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
        {allocationId && (
          <DecimalField
            control={form.control}
            name="plannedVolume"
            label="Объём задачи"
            required
          />
        )}
        <FormActions onCancel={onClose} submitLabel="Поставить" />
      </Form>
    </Modal>
  );
}
