import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { movePoint } from '../../../shared/lib/decimal';
import { toDecimal } from '../../../shared/lib/schema';
import { today } from '../../../shared/lib/format';
import { useEditedVersion } from '../../../shared/lib/editedVersion';
import { Modal } from '../../../shared/ui/Modal';
import {
  DateField,
  DecimalField,
  Form,
  TextAreaField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { transferSchema, type TransferForm } from '../schema';
import { teamApi, type TeamRow } from '../teamApi';
import { CandidatePicker } from './CandidatePicker';
import { AssignmentActions } from './AssignmentActions';
import { useRefreshTeam } from './useRefreshTeam';

/**
 * Передача проекта AdWave (ТЗ 2.1 §5): с даты, целиком или частью доли. Прежнее назначение
 * закрывается, к переданной части применяется ставка исходного исполнителя. Ключ повтора
 * один на открытие формы: повторная отправка не создаёт дублей.
 */
export function TransferModal({
  row,
  target,
  onClose,
}: {
  row: TeamRow;
  target: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const edit = useEditedVersion(row);
  const [key] = useState(() => crypto.randomUUID());
  const share = movePoint(row.sharePercent, 0);
  const form = useForm<TransferForm>({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      projectRoleId: row.projectRoleId,
      employeeId: '',
      validFrom: today(),
      sharePercent: share,
      comment: '',
    },
  });
  const save = useMutation({
    mutationFn: (values: TransferForm) =>
      teamApi.transfer(row.id, target, {
        version: edit.base.version,
        employeeId: values.employeeId,
        validFrom: values.validFrom,
        sharePercent: toDecimal(values.sharePercent),
        comment: values.comment.trim(),
        idempotencyKey: key,
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Проект передан');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title={`Передать: ${row.employeeName}`} onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <p className="hint">
          {row.roleName}, доля {share} %. При частичной передаче у текущего
          исполнителя остаётся остаток доли.
        </p>
        <CandidatePicker
          control={form.control}
          projectId={row.projectId ?? ''}
          target={target}
          exclude={row.employeeId}
          fixedRole
        />
        <DateField
          control={form.control}
          name="validFrom"
          label="С даты"
          min={row.validFrom}
          required
        />
        <DecimalField
          control={form.control}
          name="sharePercent"
          label="Передаваемая доля, %"
          required
        />
        <TextAreaField
          control={form.control}
          name="comment"
          label="Причина передачи"
          required
          maxLength={1000}
        />
        <AssignmentActions
          row={row}
          edit={edit}
          save={save}
          onCancel={onClose}
          submitLabel="Передать"
        />
      </Form>
    </Modal>
  );
}
