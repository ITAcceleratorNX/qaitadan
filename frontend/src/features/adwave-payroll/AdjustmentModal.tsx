import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { sum } from '../../shared/lib/decimal';
import { formatMoney, today } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import {
  Form,
  FormActions,
  MoneyField,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { monthOf, monthOptions } from '../accruals/format';
import { payrollApi } from './api';

const schema = z.object({
  target: z.string().min(1, 'Выберите сотрудника'),
  kind: z.enum(['ADJUSTMENT', 'PENALTY']),
  direction: z.enum(['PLUS', 'MINUS']),
  amount: z
    .string()
    .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Сумма в тенге, например 5000'),
  targetMonth: z.string().min(1),
  reason: z.string().trim().min(1, 'Укажите основание').max(1000),
});
export interface AdjustmentPreset {
  employeeId: string;
  /** Со знаком: разница, которую осталось учесть */
  amount: string;
  projectId: string | null;
  sourceStatementId: string;
  reason: string;
}
type Values = z.infer<typeof schema>;

/** Кому поправка. С проектом — участник, которому расчёт за проект не начисляет. */
export interface AdjustmentTarget {
  id: string;
  name: string;
  preliminary?: string;
  project?: { id: string; name: string };
}
const targetKey = (t: AdjustmentTarget) =>
  t.project ? `${t.id}/${t.project.id}` : t.id;

/**
 * Поправка или штраф (ТЗ 2.2 §6): целевой месяц, основание и сумма; показывается результат
 * до и после. Запись не редактируется — отмена встречной поправкой.
 */
export function AdjustmentModal({
  month,
  employees,
  preset,
  onClose,
  onSaved,
}: {
  month: string;
  employees: AdjustmentTarget[];
  /** Позднее исправление защищённой ведомости: месяц учёта — открытый */
  preset?: AdjustmentPreset;
  onClose: () => void;
  onSaved: () => unknown;
}) {
  const toast = useToast();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      target: preset?.employeeId ?? '',
      kind: preset ? 'ADJUSTMENT' : 'PENALTY',
      direction: preset && !preset.amount.startsWith('-') ? 'PLUS' : 'MINUS',
      amount: preset?.amount.replace('-', '') ?? '',
      targetMonth: preset ? monthOf(today()) : month,
      reason: preset?.reason ?? '',
    },
  });
  const [target, kind, direction, amount] = useWatch({
    control: form.control,
    name: ['target', 'kind', 'direction', 'amount'],
  });
  const find = (key: string) => employees.find((e) => targetKey(e) === key);
  const before = find(target)?.preliminary;
  const signed =
    kind === 'PENALTY' || direction === 'MINUS' ? `-${amount}` : amount;
  const after =
    before && /^\d+(\.\d+)?$/.test(amount) ? sum([before, signed]) : null;
  const save = useMutation({
    mutationFn: (v: Values) =>
      payrollApi.adjust({
        employeeId: find(v.target)?.id ?? v.target,
        projectId: find(v.target)?.project?.id,
        kind: v.kind,
        amount:
          v.kind === 'PENALTY' || v.direction === 'PLUS'
            ? v.amount
            : `-${v.amount}`,
        targetMonth: v.targetMonth,
        reason: v.reason,
        ...(preset && {
          projectId: preset.projectId,
          sourceStatementId: preset.sourceStatementId,
        }),
      }),
    onSuccess: async () => {
      await onSaved();
      toast.success('Сохранено. Начисления обновляются');
      onClose();
    },
  });
  return (
    <Modal title="Поправка или штраф" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="target"
          label="Сотрудник"
          required
          options={employees.map((e) => ({
            value: targetKey(e),
            label: e.project ? `${e.name} — ${e.project.name}` : e.name,
          }))}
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
          options={
            preset ? monthOptions(monthOf(today()), 1) : monthOptions(month, 0)
          }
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
