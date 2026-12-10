import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { ScopeItemResponse } from '../../../shared/api/schema';
import { formatQuantity } from '../../../shared/lib/format';
import { Modal } from '../../../shared/ui/Modal';
import {
  DecimalField,
  Form,
  FormActions,
  SelectField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import type { Project } from '../api';
import {
  allocationSchema,
  allocationVolume,
  type AllocationForm,
} from '../schema';
import { isOpen, teamApi, teamKey } from '../teamApi';
import { useRefreshTeam } from '../team/useRefreshTeam';

/**
 * Объём позиции исполнителю. Сумма одновременно распределённого не больше договорного
 * объёма — это проверяет сервер; пустой объём снимает распределение.
 */
export function AllocationModal({
  project,
  item,
  target,
  onClose,
}: {
  project: Project;
  item: ScopeItemResponse;
  target: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const team = useQuery({
    queryKey: teamKey(project.id),
    queryFn: ({ signal }) => teamApi.all(project.id, signal),
  });
  const members = (team.data ?? []).filter(
    (row) =>
      isOpen(row) &&
      row.stage === 'CONFIRMED' &&
      (!target || row.roleCode === 'TARGETOLOGIST'),
  );
  const form = useForm<AllocationForm>({
    resolver: zodResolver(allocationSchema),
    defaultValues: { assignmentId: '', plannedVolume: '' },
  });
  const save = useMutation({
    mutationFn: (values: AllocationForm) =>
      teamApi.allocate(project.id, target, {
        version: project.version ?? 0,
        scopeItemId: item.id,
        assignmentId: values.assignmentId,
        plannedVolume: allocationVolume(values),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Объём распределён');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title={`Распределить: ${item.name}`} onClose={onClose}>
      {item.plannedVolume && (
        <p className="hint">
          По договору {formatQuantity(item.plannedVolume)}
          {item.unallocatedVolume !== undefined &&
            item.unallocatedVolume !== null &&
            `, не распределено ${formatQuantity(item.unallocatedVolume)}`}
          .
        </p>
      )}
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="assignmentId"
          label="Исполнитель"
          required
          options={members.map((row) => ({
            value: row.id,
            label: `${row.employeeName} · ${row.roleName}`,
          }))}
        />
        <DecimalField
          control={form.control}
          name="plannedVolume"
          label="Объём"
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить" />
      </Form>
    </Modal>
  );
}
