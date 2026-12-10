import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { formatMoney, today } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import {
  DateField,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useToast } from '../../shared/ui/Toast';
import { DEALS_KEY, proposalsApi } from './api';
import { useRefreshDeals, type DealModalProps } from './useRefreshDeals';
import { useDealCalculations } from './proposal/useProposalEditing';
import { confirmationSchema, type ConfirmationValues } from './proposal/schema';

/** Клиент подтверждает конкретную отправленную версию, а не введённую вручную сумму. */
export function FinalProposalModal({ deal, onClose }: DealModalProps) {
  const toast = useToast();
  const refresh = useRefreshDeals();
  const proposals = useQuery({
    queryKey: [...DEALS_KEY, deal.id, 'proposals'],
    queryFn: ({ signal }) => proposalsApi.list(deal.id, signal),
  });
  const calculations = useDealCalculations(deal.id);
  const sent =
    proposals.data?.filter(
      (p) =>
        p.kind === 'FINAL' &&
        p.status === 'SENT' &&
        calculations.data?.some(
          (c) => c.id === p.sourceCalculationId && c.status === 'FIXED',
        ),
    ) ?? [];
  const form = useForm<ConfirmationValues>({
    resolver: zodResolver(confirmationSchema),
    defaultValues: { proposalId: '', confirmedOn: today(), comment: '' },
  });
  const save = useMutation({
    mutationFn: async ({ proposalId, ...values }: ConfirmationValues) => {
      const selected = sent.find((p) => p.id === proposalId);
      if (!selected)
        throw new Error('Обновите список и выберите отправленное КП');
      return proposalsApi.confirm(selected.id, {
        ...values,
        version: selected.version,
      });
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Подтверждение клиента сохранено');
      onClose();
    },
  });
  return (
    <Modal title="Подтверждение финального КП" onClose={onClose}>
      <ErrorBanner error={proposals.error ?? calculations.error} />
      {proposals.isPending && <Loading />}
      {proposals.isSuccess && calculations.isSuccess && sent.length === 0 && (
        <p className="hint">
          Сначала создайте и отметьте отправленным финальное КП в разделе
          «Коммерческие предложения».
        </p>
      )}
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="proposalId"
          label="Отправленная версия"
          required
          options={sent.map((p) => ({
            value: p.id,
            label: `№${String(p.number)} · ${formatMoney(p.totalAmount, p.currency)}`,
          }))}
        />
        <DateField
          control={form.control}
          name="confirmedOn"
          label="Дата подтверждения"
          max={today()}
          required
        />
        <TextAreaField
          control={form.control}
          name="comment"
          label="Комментарий клиента"
          maxLength={4000}
          required
        />
        <FormActions
          onCancel={onClose}
          disabled={!sent.length || proposals.isError || calculations.isError}
          submitLabel="Подтвердить финальное КП"
        />
      </Form>
    </Modal>
  );
}
