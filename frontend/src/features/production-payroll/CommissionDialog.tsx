import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { SENSITIVE } from '../../shared/api/sensitive';
import { useEditedVersion } from '../../shared/lib/editedVersion';
import { formatDate, formatMoney, today } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { EditActions } from '../../shared/ui/EditActions';
import {
  DateField,
  FieldRow,
  Form,
  MoneyField,
  TextAreaField,
} from '../../shared/ui/form';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { useToast } from '../../shared/ui/Toast';
import {
  productionPayrollApi,
  productionPayrollKey,
  type CommissionFacts,
} from './api';
import { FactHistory } from './FactHistory';
import {
  commissionBody,
  commissionSchema,
  type CommissionForm,
} from './schema';
import { useRefreshPayroll } from './usePayrollMonth';

type Version = NonNullable<CommissionFacts['current']>;
const describe = ({ clientPaidOn, baseAmount }: Version) =>
  [
    clientPaidOn ? `оплачено ${formatDate(clientPaidOn)}` : 'оплаты нет',
    baseAmount === null
      ? 'база не подтверждена'
      : `база ${formatMoney(baseAmount)}`,
  ].join(', ');

/** Оплата клиента и база комиссии: факты договора, которые подтверждает финансист (ТЗ 3.2 §5). */
export function CommissionDialog({
  periodId,
  onClose,
}: {
  periodId: string;
  onClose: () => void;
}) {
  const facts = useQuery({
    ...SENSITIVE,
    queryKey: [...productionPayrollKey, 'commission', periodId],
    queryFn: ({ signal }) => productionPayrollApi.commission(periodId, signal),
  });
  return (
    <Modal title="Оплата клиента и база комиссии" onClose={onClose}>
      <ProtectedError error={facts.error} />
      {facts.isPending && <Loading />}
      {facts.data && <Facts facts={facts.data} onClose={onClose} />}
    </Modal>
  );
}

function Facts({
  facts,
  onClose,
}: {
  facts: CommissionFacts;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshPayroll();
  const { current, contractAmount } = facts;
  const edit = useEditedVersion({ version: current?.versionNo, current });
  const form = useForm<CommissionForm>({
    resolver: zodResolver(commissionSchema),
    defaultValues: {
      clientPaidOn: current?.clientPaidOn ?? '',
      baseAmount: current?.baseAmount ?? '',
      reason: '',
    },
  });
  const save = useMutation({
    mutationFn: (values: CommissionForm) =>
      productionPayrollApi.confirmCommission(facts.projectPeriodId, {
        expectedVersion: edit.base.version ?? null,
        ...commissionBody(values),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Сохранено. Начисления обновляются');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <>
      <p className="hint">
        {facts.projectName}, период {formatDate(facts.startsOn)} —{' '}
        {formatDate(facts.endsOn)}
        {contractAmount !== null && (
          <>
            . Сумма договора {formatMoney(contractAmount)}{' '}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                form.setValue('baseAmount', contractAmount, {
                  shouldDirty: true,
                });
              }}
            >
              Подставить как базу
            </Button>
          </>
        )}
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <FieldRow>
          <DateField
            control={form.control}
            name="clientPaidOn"
            label="Клиент оплатил"
            max={today()}
          />
          <MoneyField
            control={form.control}
            name="baseAmount"
            label="База комиссии"
          />
        </FieldRow>
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание"
          required
          maxLength={1000}
        />
        <EditActions
          edit={edit}
          changes={() => (current ? [`Сейчас: ${describe(current)}.`] : [])}
          save={save}
          onCancel={onClose}
        />
      </Form>
      <FactHistory versions={facts.versions} describe={describe} />
    </>
  );
}
