import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { isDecimal, sum } from '../../shared/lib/decimal';
import { formatMoney, signedMoney, today } from '../../shared/lib/format';
import { useRequestKey } from '../../shared/lib/requestKey';
import { toDecimal } from '../../shared/lib/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  DecimalField,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { formatMonth, monthOf, monthOptions } from '../accruals/format';
import { activeEmployeesQuery } from '../employees/api';
import { useReferences } from '../references/ReferencesContext';
import { productionPayrollApi, type Line } from './api';
import { lineTitle } from './explain';
import { missingAmount } from './lineFix';
import {
  adjustmentBody,
  adjustmentSchema,
  type AdjustmentForm,
} from './schema';
import { useRefreshPayroll } from './usePayrollMonth';

/** Кому и к чему поправка; без строки — общая поправка сотрудника. */
export interface AdjustmentTarget {
  id: string;
  name: string;
  total: string;
  line?: Line;
}

/** Утверждённую сумму исправляют в открытом месяце: в этом или в ближайшем следующем. */
function adjustmentMonths(month: string, isMonthOpen: boolean) {
  const options = monthOptions(monthOf(today()), 1).filter(
    ({ value }) => value > month,
  );
  return isMonthOpen
    ? [{ value: month, label: formatMonth(month) }, ...options.reverse()]
    : options.reverse();
}

/**
 * Поправка (ТЗ 3.2 §6): сумма со знаком, причина и открытый месяц. У строки остаётся ссылка на
 * неё, а сама строка не меняется.
 */
export function AdjustmentDialog({
  directionId,
  month,
  isMonthOpen,
  target,
  onClose,
}: {
  directionId: string;
  month: string;
  isMonthOpen: boolean;
  target?: AdjustmentTarget;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshPayroll();
  const requestKey = useRequestKey();
  const { label } = useReferences();
  const line = target?.line;
  const currency = line?.basis.currency ?? 'KZT';
  // Черновик исправляют в его же месяце, пока тот открыт
  const isFixedMonth = line?.accrualStatus === 'DRAFT';
  const months = adjustmentMonths(month, isMonthOpen);
  const people = useQuery({ ...activeEmployeesQuery, enabled: !target });
  const form = useForm<AdjustmentForm>({
    resolver: zodResolver(adjustmentSchema),
    defaultValues: {
      employeeId: target?.id ?? '',
      month: isFixedMonth ? month : (months[0]?.value ?? month),
      amount: (line && currency === 'KZT' && missingAmount(line)) || '',
      reason: '',
    },
  });
  const [amount, chosenMonth] = useWatch({
    control: form.control,
    name: ['amount', 'month'],
  });
  const save = useMutation({
    mutationFn: (values: AdjustmentForm) => {
      const body = {
        directionId,
        accrualId: line?.accrualId ?? null,
        ...adjustmentBody(values),
      };
      return productionPayrollApi.adjust({
        ...body,
        idempotencyKey: requestKey(body),
      });
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Поправка сохранена. Начисления обновляются');
      onClose();
    },
  });
  const typed = toDecimal(amount);
  const showsResult =
    target && currency === 'KZT' && chosenMonth === month && isDecimal(typed);
  return (
    <Modal
      title={target ? `Поправка: ${target.name}` : 'Поправка'}
      onClose={onClose}
    >
      {line && (
        <p className="hint">
          {[
            line.project?.name,
            lineTitle(line, label),
            line.amount && formatMoney(line.amount),
          ]
            .filter(Boolean)
            .join(' · ')}
          . Сама строка не изменится, поправка ляжет рядом.
        </p>
      )}
      <Form form={form} onSubmit={save.mutateAsync}>
        {!target && (
          <SelectField
            control={form.control}
            name="employeeId"
            label="Получатель"
            required
            options={(people.data ?? [])
              .filter(({ directions }) =>
                directions.some(({ id }) => id === directionId),
              )
              .map(({ id, fullName }) => ({ value: id, label: fullName }))}
          />
        )}
        <DecimalField
          control={form.control}
          name="amount"
          label={`Сумма со знаком, ${currency === 'KZT' ? '₸' : currency}`}
          placeholder="−5000"
          required
        />
        {!isFixedMonth && (
          <SelectField
            control={form.control}
            name="month"
            label="Месяц, в который войдёт поправка"
            required
            options={months}
          />
        )}
        <TextAreaField
          control={form.control}
          name="reason"
          label="Причина"
          required
          maxLength={500}
        />
        {showsResult && (
          <p className="hint">
            Сейчас рассчитано {formatMoney(target.total)}, поправка{' '}
            {signedMoney(typed)} → станет{' '}
            <strong>{formatMoney(sum([target.total, typed]))}</strong>
          </p>
        )}
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
