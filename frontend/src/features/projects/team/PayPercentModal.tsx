import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { useEditedVersion } from '../../../shared/lib/editedVersion';
import { useRequestKey } from '../../../shared/lib/requestKey';
import { Modal } from '../../../shared/ui/Modal';
import {
  DecimalField,
  Form,
  SelectField,
  TextAreaField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { useReferences } from '../../references/ReferencesContext';
import {
  payPercentBody,
  payPercentSchema,
  type PayPercentForm,
} from '../schema';
import { teamApi, type TeamRow } from '../teamApi';
import type { VolumeRow } from '../volumes';
import { AssignmentActions } from './AssignmentActions';
import { PayPercentHistory } from './PayPercentHistory';
import { useRefreshTeam } from './useRefreshTeam';
import { VolumeCell } from './VolumeCell';

/**
 * Процент для оплаты за договорный период (ТЗ Production 3.1 §4): как в условиях, из объёмов
 * или вручную с причиной. Каждое решение — новая версия, начислений не создаёт.
 */
export function PayPercentModal({
  row,
  volumes,
  onClose,
}: {
  row: TeamRow;
  volumes: VolumeRow[];
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const requestKey = useRequestKey();
  const { options } = useReferences();
  const edit = useEditedVersion(row);
  // Период открытого диалога не меняется, даже если пересчитали готовность
  const periodId = edit.base.payroll?.periodId ?? '';
  const form = useForm<PayPercentForm>({
    resolver: zodResolver(payPercentSchema),
    defaultValues: {
      source: row.payroll?.payPercent?.source === 'MANUAL' ? 'MANUAL' : '',
      percent: '',
      reason: '',
    },
  });
  const source = useWatch({ control: form.control, name: 'source' });
  const termHasNoSource =
    row.payroll?.gaps?.includes('PAY_PERCENT_SOURCE_NOT_SET') ?? false;
  const save = useMutation({
    mutationFn: (values: PayPercentForm) => {
      const body = {
        version: edit.base.version,
        projectPeriodId: periodId,
        ...payPercentBody(values),
      };
      return teamApi.choosePercent(row.id, {
        ...body,
        idempotencyKey: requestKey(body),
      });
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Процент для оплаты сохранён');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title={`Процент для оплаты: ${row.employeeName}`} onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        {volumes.length > 0 && (
          <div className="hint">
            <VolumeCell volumes={volumes} />
          </div>
        )}
        <SelectField
          control={form.control}
          name="source"
          label="Откуда брать процент"
          required
          options={[
            { value: '', label: 'Как в условиях оплаты' },
            ...options('payPercentSource'),
          ]}
        />
        {source === '' && termHasNoSource && (
          <p className="hint is-warning">
            В условиях оплаты источник не выбран: процент останется
            неуточнённым. Выберите источник здесь или в условиях.
          </p>
        )}
        {source === 'MANUAL' && (
          <DecimalField
            control={form.control}
            name="percent"
            label="Процент для оплаты, %"
            required
          />
        )}
        <TextAreaField
          control={form.control}
          name="reason"
          label="Причина"
          required
          maxLength={1000}
        />
        <AssignmentActions
          row={row}
          edit={edit}
          save={save}
          onCancel={onClose}
        />
      </Form>
      <PayPercentHistory assignmentId={row.id} periodId={periodId} />
    </Modal>
  );
}
