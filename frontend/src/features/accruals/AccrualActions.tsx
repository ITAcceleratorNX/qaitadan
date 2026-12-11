import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toDecimal } from '../../shared/lib/schema';
import { Modal } from '../../shared/ui/Modal';
import { useToast } from '../../shared/ui/Toast';
import {
  Form,
  FormActions,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { accrualsApi, periodsApi, type AccrualDetail } from './api';
import { formatMonth } from './format';
import {
  adjustmentSchema,
  basisSchema,
  type AdjustmentForm,
  type BasisForm,
} from './schema';

function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: accrualsApi.key }),
      queryClient.invalidateQueries({ queryKey: periodsApi.key }),
    ]);
}

/** Корректировка подтверждённой строки: черновик текущего открытого месяца (ADR-29 D6). */
export function AdjustmentModal({
  accrual,
  onClose,
}: {
  accrual: AccrualDetail;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefresh();
  const form = useForm<AdjustmentForm>({
    resolver: zodResolver(adjustmentSchema),
    defaultValues: { amount: '', reason: '' },
  });
  return (
    <Modal title="Корректировка начисления" onClose={onClose}>
      <p className="hint">
        Исходная строка и закрытый месяц не меняются. Корректировка — сумма со
        знаком в текущем месяце; она подтверждается вместе с ним. Итог с
        корректировками не может стать отрицательным.
      </p>
      <Form
        form={form}
        onSubmit={async ({ amount, reason }) => {
          await accrualsApi.adjust(
            accrual.id,
            toDecimal(amount),
            reason.trim(),
          );
          await refresh();
          toast.success('Корректировка добавлена');
          onClose();
        }}
      >
        <TextField
          control={form.control}
          name="amount"
          label={`Сумма со знаком, ${accrual.currency}`}
          required
          inputMode="decimal"
          autoComplete="off"
        />
        <TextAreaField
          control={form.control}
          name="reason"
          label="Причина"
          required
          maxLength={500}
        />
        <FormActions onCancel={onClose} submitLabel="Добавить корректировку" />
      </Form>
    </Modal>
  );
}

/** Подтверждение основания проектной ставки: без него месяц не подтвердить (ТЗ §5). */
export function BasisModal({
  accrual,
  onClose,
}: {
  accrual: AccrualDetail;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefresh();
  const form = useForm<BasisForm>({
    resolver: zodResolver(basisSchema),
    defaultValues: { comment: '' },
  });
  return (
    <Modal title="Подтвердить основание ставки" onClose={onClose}>
      <p className="hint">
        Подтвердите, что участие за {formatMonth(accrual.accrualMonth)}{' '}
        соответствует договорённости. Пересчёт строки снимет подтверждение.
      </p>
      <Form
        form={form}
        onSubmit={async ({ comment }) => {
          await accrualsApi.confirmBasis(
            accrual.id,
            accrual.version,
            comment.trim() || null,
          );
          await refresh();
          toast.success('Основание подтверждено');
          onClose();
        }}
      >
        <TextAreaField
          control={form.control}
          name="comment"
          label="Комментарий"
          maxLength={1000}
        />
        <FormActions onCancel={onClose} submitLabel="Подтвердить" />
      </Form>
    </Modal>
  );
}
