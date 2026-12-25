import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { SENSITIVE } from '../../shared/api/sensitive';
import { useEditedVersion } from '../../shared/lib/editedVersion';
import { formatMoney } from '../../shared/lib/format';
import { EditActions } from '../../shared/ui/EditActions';
import { Form, MoneyField, TextAreaField } from '../../shared/ui/form';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { useToast } from '../../shared/ui/Toast';
import { formatMonth } from '../accruals/format';
import {
  productionPayrollApi,
  productionPayrollKey,
  type SalaryAmount,
} from './api';
import { FactHistory } from './FactHistory';
import { salaryBody, salarySchema, type SalaryForm } from './schema';
import { useRefreshPayroll } from './usePayrollMonth';

type Version = NonNullable<SalaryAmount['current']>;
const describe = ({ amount }: Version) =>
  amount === null ? 'сумма отменена' : formatMoney(amount);

/** Оклад за неполный месяц, когда по правилам направления сумму вносит финансист (ТЗ 3.2 §3). */
export function SalaryDialog({
  employeeId,
  month,
  onClose,
}: {
  employeeId: string;
  month: string;
  onClose: () => void;
}) {
  const salary = useQuery({
    ...SENSITIVE,
    queryKey: [...productionPayrollKey, 'salary', employeeId, month],
    queryFn: ({ signal }) =>
      productionPayrollApi.salary(employeeId, month, signal),
  });
  return (
    <Modal title={`Оклад за ${formatMonth(month)}`} onClose={onClose}>
      <ProtectedError error={salary.error} />
      {salary.isPending && <Loading />}
      {salary.data && <Amount salary={salary.data} onClose={onClose} />}
    </Modal>
  );
}

function Amount({
  salary,
  onClose,
}: {
  salary: SalaryAmount;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshPayroll();
  const { current } = salary;
  const hasAmount = Boolean(current?.amount);
  const edit = useEditedVersion({ version: current?.versionNo, current });
  const form = useForm<SalaryForm>({
    resolver: zodResolver(salarySchema(hasAmount)),
    defaultValues: { amount: current?.amount ?? '', reason: '' },
  });
  const save = useMutation({
    mutationFn: (values: SalaryForm) =>
      productionPayrollApi.enterSalary(salary.employeeId, salary.month, {
        expectedVersion: edit.base.version ?? null,
        ...salaryBody(values),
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
        {salary.employeeName}. Сумма за весь месяц — одна для всех направлений
        сотрудника.
        {hasAmount && ' Пустое поле отменит внесённую сумму.'}
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <MoneyField
          control={form.control}
          name="amount"
          label="Оклад за месяц"
          required={!hasAmount}
        />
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
      <FactHistory versions={salary.versions} describe={describe} />
    </>
  );
}
