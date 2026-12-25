import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import type { ScopeItemResponse } from '../../../shared/api/schema';
import { useEditedVersion } from '../../../shared/lib/editedVersion';
import { formatQuantity } from '../../../shared/lib/format';
import { EditActions } from '../../../shared/ui/EditActions';
import { Modal } from '../../../shared/ui/Modal';
import {
  DecimalField,
  FieldRow,
  Form,
  SelectField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { useReferences } from '../../references/ReferencesContext';
import type { Project } from '../api';
import { isOpen, teamApi, teamKey } from '../teamApi';
import { useRefreshTeam } from '../team/useRefreshTeam';
import { projectVolumesQuery } from '../volumes';
import {
  allocationSchemaFor,
  allocationVolume,
  type AllocationForm,
} from './allocation';
import { AllocationPreview } from './AllocationPreview';

const MODES = [
  { value: 'VOLUME', label: 'Количество' },
  { value: 'SHARE', label: 'Доля от договора, %' },
];

/** Что стало с позицией, пока заполняли форму. */
function itemChanges(before: ScopeItemResponse, after: ScopeItemResponse) {
  const text = (value: string | null | undefined) =>
    value ? formatQuantity(value) : 'не задано';
  return [
    before.plannedVolume !== after.plannedVolume &&
      `План по договору: был ${text(before.plannedVolume)}, стал ${text(after.plannedVolume)}.`,
    before.unallocatedVolume !== after.unallocatedVolume &&
      `Не распределено: было ${text(before.unallocatedVolume)}, стало ${text(after.unallocatedVolume)}.`,
  ].filter((change) => change !== false);
}

/**
 * Объём позиции исполнителю: количеством или точной долей. Остаток видно до сохранения, но
 * последнее слово за сервером: он проверяет сумму планов в одно и то же время.
 */
export function AllocationModal({
  project,
  item,
  periodId,
  target,
  onClose,
}: {
  project: Project;
  item: ScopeItemResponse;
  periodId?: string;
  target: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const { workUnits } = useReferences();
  const edit = useEditedVersion({
    version: project.version,
    item,
  });
  const team = useQuery({
    queryKey: teamKey(project.id),
    queryFn: ({ signal }) => teamApi.all(project.id, signal),
  });
  const volumes = useQuery(projectVolumesQuery(project.id, periodId));
  const members = (team.data ?? []).filter(
    (row) =>
      isOpen(row) &&
      row.stage === 'CONFIRMED' &&
      (!target || row.roleCode === 'TARGETOLOGIST'),
  );
  const planned = item.plannedVolume ?? '0';
  const unit = workUnits.find(({ id }) => id === item.workUnitId);
  const form = useForm<AllocationForm>({
    resolver: zodResolver(allocationSchemaFor(planned, unit)),
    defaultValues: {
      assignmentId: '',
      mode: 'VOLUME',
      plannedVolume: '',
      share: '',
    },
  });
  const values = useWatch({ control: form.control }) as AllocationForm;
  const planOf = (assignmentId: string) =>
    volumes.data?.find(
      (row) => row.assignmentId === assignmentId && row.scopeItemId === item.id,
    );
  const save = useMutation({
    mutationFn: (submitted: AllocationForm) =>
      teamApi.allocate(project.id, target, {
        version: edit.base.version ?? 0,
        scopeItemId: item.id,
        assignmentId: submitted.assignmentId,
        plannedVolume: allocationVolume(submitted, planned),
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
          onSelect={(id) => {
            // Пустое поле снимает план, поэтому показываем уже распределённое
            const current = planOf(id);
            form.setValue('plannedVolume', current?.allocated ?? '');
            form.setValue('share', current?.sharePercent ?? '');
          }}
        />
        <FieldRow>
          <SelectField
            control={form.control}
            name="mode"
            label="Как задать"
            options={MODES}
          />
          {values.mode === 'SHARE' ? (
            <DecimalField
              control={form.control}
              name="share"
              label="Доля, %"
              required
            />
          ) : (
            <DecimalField
              control={form.control}
              name="plannedVolume"
              label="Объём"
            />
          )}
        </FieldRow>
        {values.assignmentId && (
          <AllocationPreview
            item={item}
            current={planOf(values.assignmentId)}
            values={values}
          />
        )}
        <EditActions
          edit={edit}
          changes={() => itemChanges(edit.base.item, item)}
          save={save}
          onCancel={onClose}
        />
      </Form>
    </Modal>
  );
}
