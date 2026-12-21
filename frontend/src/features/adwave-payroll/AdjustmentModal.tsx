import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { sum } from '../../shared/lib/decimal';
import { formatMoney } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import {
  Form,
  FormActions,
  MoneyField,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { monthOptions } from '../accruals/format';
import { payrollApi } from './api';

const schema = z.object({
  employeeId: z.string().min(1, 'Выберите сотрудника'),
  kind: z.enum(['ADJUSTMENT', 'PENALTY']),
  direction: z.enum(['PLUS', 'MINUS']),
  amount: z
    .string()
    .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Сумма в тенге, например 5000'),
  targetMonth: z.string().min(1),
  reason: z.string().trim().min(1, 'Укажите основание').max(1000),
});
type Values = z.infer<typeof schema>;

/**
 * Поправка или штраф (ТЗ 2.2 §6): целевой месяц, основание и сумма; показывается результат
 * до и после. Запись не редактируется — отмена встречной поправкой.
 */
export function AdjustmentModal({
  month,
  employees,
  onClose,
  onSaved,
}: {
  month: string;
  employees: { id: string; name: string; preliminary: string }[];
  onClose: () => void;
  onSaved: () => unknown;
}) {
  const toast = useToast();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      employeeId: '',
      kind: 'PENALTY',
      direction: 'MINUS',
      amount: '',
      targetMonth: month,
      reason: '',
    },
  });
  const [employeeId, kind, direction, amount] = useWatch({
    control: form.control,
    name: ['employeeId', 'kind', 'direction', 'amount'],
  });
  const before = employees.find((e) => e.id === employeeId)?.preliminary;
  const signed =
    kind === 'PENALTY' || direction === 'MINUS' ? `-${amount}` : amount;
  const after =
    before && /^\d+(\.\d+)?$/.test(amount) ? sum([before, signed]) : null;
  const save = useMutation({
    mutationFn: (v: Values) =>
      payrollApi.adjust({
        employeeId: v.employeeId,
        kind: v.kind,
        amount:
          v.kind === 'PENALTY' || v.direction === 'PLUS'
            ? v.amount
            : `-${v.amount}`,
        targetMonth: v.targetMonth,
        reason: v.reason,
      }),
    onSuccess: async () => {
      await onSaved();
      toast.success('Сохранено. Расчёт месяца нужно пересчитать');
      onClose();
    },
  });
  return (
    <Modal title="Поправка или штраф" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="employeeId"
          label="Сотрудник"
          required
          options={employees.map((e) => ({ value: e.id, label: e.name }))}
        />
        <SelectField
          control={form.control}
          name="kind"
          label="Вид"
          required
          options={[
            { value: 'PENALTY', label: 'Штраф — вычитается' },
            { value: 'ADJUSTMENT', label: 'Поправка' },
          ]}
        />
        {kind === 'ADJUSTMENT' && (
          <SelectField
            control={form.control}
            name="direction"
            label="Направление поправки"
            options={[
              { value: 'PLUS', label: 'Добавить' },
              { value: 'MINUS', label: 'Уменьшить' },
            ]}
          />
        )}
        <MoneyField
          control={form.control}
          name="amount"
          label="Сумма, ₸"
          required
        />
        <SelectField
          control={form.control}
          name="targetMonth"
          label="Месяц учёта"
          required
          options={monthOptions(month, 0)}
        />
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание"
          required
          maxLength={1000}
        />
        {before && (
          <p className="hint">
            Сейчас к выплате: {formatMoney(before)}
            {after && (
              <>
                {' '}
                → после: <strong>{formatMoney(after)}</strong>
              </>
            )}
          </p>
        )}
        <FormActions onCancel={onClose} submitLabel="Сохранить" />
      </Form>
    </Modal>
  );
}
