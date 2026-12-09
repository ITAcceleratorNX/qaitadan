import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { formatMoney } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import {
  CheckboxField,
  DecimalField,
  Form,
  FormActions,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { proposalsApi } from './api';
import {
  finalProposalBody,
  finalProposalSchema,
  type FinalProposalForm,
} from './schema';
import { useRefreshDeals, type DealModalProps } from './useRefreshDeals';

/**
 * Финальное КП (1.7) вручную: объём и сумма, подтверждённые клиентом. В CRM это финальная
 * версия КП из одной ручной позиции, отправленная и согласованная. Сумма сделки берётся из неё.
 */
export function FinalProposalModal({ deal, onClose }: DealModalProps) {
  const toast = useToast();
  const refresh = useRefreshDeals();
  const form = useForm<FinalProposalForm>({
    resolver: zodResolver(finalProposalSchema),
    defaultValues: { scope: '', amount: deal.amount ?? '', confirmed: false },
  });
  // Версия КП, созданная неудачной попыткой: повтор продолжит её, а не создаст новую
  const draft = useRef<{ id: string; version: number; status: string } | null>(
    null,
  );
  const save = useMutation({
    mutationFn: async (values: FinalProposalForm) => {
      let proposal =
        draft.current ??
        (await proposalsApi.create(deal.id, finalProposalBody(values)));
      draft.current = proposal;
      if (proposal.status === 'DRAFT') {
        proposal = await proposalsApi.send(proposal.id, proposal.version);
        draft.current = proposal;
      }
      return proposalsApi.approve(proposal.id, proposal.version);
    },
    onSuccess: async (proposal) => {
      await refresh();
      toast.success(
        `Финальное КП согласовано: ${formatMoney(proposal.totalAmount)}`,
      );
      onClose();
    },
  });
  return (
    <Modal title="Финальное КП" onClose={onClose}>
      <p className="hint">
        Модуль КП ещё не подключён: зафиксируйте итог, согласованный с клиентом
        вне CRM. Сумма сделки станет равной сумме КП.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={form.control}
          name="scope"
          label="Согласованный объём работ"
          placeholder="Например, SMM: 12 постов и 4 рилса в месяц"
          required
        />
        <DecimalField
          control={form.control}
          name="amount"
          label="Сумма, KZT"
          required
        />
        <CheckboxField
          control={form.control}
          name="confirmed"
          label="Клиент подтвердил финальное КП"
        />
        <FormActions onCancel={onClose} submitLabel="Зафиксировать" />
      </Form>
    </Modal>
  );
}
