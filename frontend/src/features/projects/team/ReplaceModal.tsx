import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { compare } from '../../../shared/lib/decimal';
import { useEditedVersion } from '../../../shared/lib/editedVersion';
import { useRequestKey } from '../../../shared/lib/requestKey';
import { Modal } from '../../../shared/ui/Modal';
import { Form, TextAreaField } from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { handoverBody, replaceSchemaFor, type ReplaceForm } from '../schema';
import { teamApi, type TeamRow } from '../teamApi';
import type { VolumeRow } from '../volumes';
import { AssignmentActions } from './AssignmentActions';
import { CandidatePicker } from './CandidatePicker';
import { HandoverFields } from './HandoverFields';
import { useRefreshTeam } from './useRefreshTeam';

/**
 * Замена: прежнее назначение закрывается с причиной и остаётся в истории. Вместе с ней
 * новому исполнителю переходит остаток плана, а не весь объём.
 */
export function ReplaceModal({
  row,
  adwave,
  volumes,
  target,
  onClose,
}: {
  row: TeamRow;
  /** Проект с оплатой AdWave: роли ограничены */
  adwave: boolean;
  /** Планы участника в периоде; у AdWave пусто */
  volumes: VolumeRow[];
  target: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const requestKey = useRequestKey();
  const edit = useEditedVersion(row);
  const availableOf = (scopeItemId: string) =>
    volumes.find((v) => v.scopeItemId === scopeItemId)?.available ?? '0';
  const form = useForm<ReplaceForm>({
    resolver: zodResolver(replaceSchemaFor(availableOf)),
    defaultValues: {
      projectRoleId: row.projectRoleId,
      employeeId: '',
      comment: '',
      handover: volumes
        .filter(({ available }) => compare(available, '0') > 0)
        .map(({ scopeItemId, itemName, available }) => ({
          scopeItemId,
          name: itemName,
          plannedVolume: available,
        })),
    },
  });
  const save = useMutation({
    mutationFn: (values: ReplaceForm) => {
      const body = {
        version: edit.base.version,
        employeeId: values.employeeId,
        projectRoleId: values.projectRoleId,
        comment: values.comment.trim(),
        ...handoverBody(values),
      };
      return teamApi.replace(row.id, target, {
        ...body,
        idempotencyKey: requestKey(body),
      });
    },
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
          adwave={adwave}
          target={target}
          exclude={row.employeeId}
        />
        <HandoverFields volumes={volumes} />
        <TextAreaField
          control={form.control}
          name="comment"
          label="Причина замены"
          required
          maxLength={1000}
        />
        <AssignmentActions
          row={row}
          edit={edit}
          save={save}
          onCancel={onClose}
          submitLabel="Заменить"
        />
      </Form>
    </Modal>
  );
}
