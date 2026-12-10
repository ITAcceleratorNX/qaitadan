import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { ProposalResponse } from '../../../shared/api/schema';
import { api, unwrap } from '../../../shared/api/client';
import { requiredText } from '../../../shared/lib/schema';
import { Modal } from '../../../shared/ui/Modal';
import {
  Form,
  FormActions,
  TextField,
  TextAreaField,
} from '../../../shared/ui/form';
import { useRefreshDeals } from '../useRefreshDeals';
const schema = z.object({
  title: requiredText(200),
  reason: requiredText(2000),
});
type Values = z.infer<typeof schema>;
export function GeneralProposalModal({
  dealId,
  proposal,
  revising = false,
  onClose,
}: {
  dealId: string;
  proposal?: ProposalResponse;
  revising?: boolean;
  onClose: () => void;
}) {
  const refresh = useRefreshDeals();
  const requestKey = useRef(crypto.randomUUID());
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: proposal?.documentInfo?.title ?? 'Общее коммерческое предложение',
      reason: revising
        ? ''
        : (proposal?.documentInfo?.reason ??
          'Предварительное знакомство с услугами агентства'),
    },
  });
  const save = useMutation({
    mutationFn: (values: Values) => {
      if (proposal && revising)
        return unwrap(
          api.POST('/api/v1/proposals/{id}/revisions', {
            params: { path: { id: proposal.id } },
            body: { version: proposal.version, reason: values.reason },
          }),
        );
      if (proposal)
        return unwrap(
          api.PATCH('/api/v1/proposals/{id}/general', {
            params: { path: { id: proposal.id } },
            body: { version: proposal.version, title: values.title },
          }),
        );
      return unwrap(
        api.POST('/api/v1/deals/{dealId}/general-proposals', {
          params: { path: { dealId } },
          body: { ...values, requestKey: requestKey.current },
        }),
      );
    },
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <Modal
      title={
        revising
          ? 'Новая редакция КП'
          : proposal
            ? 'Изменить черновик КП'
            : 'Предварительное общее КП'
      }
      onClose={onClose}
    >
      <p className="hint">
        {revising
          ? 'История сохранится. При изменении цены или объёмов сначала создайте новую версию расчёта.'
          : 'Расчёт и услуги не требуются. Прикрепите подготовленный файл в списке КП, затем отметьте отправку.'}
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        {!revising && (
          <TextField
            control={form.control}
            name="title"
            label="Название"
            maxLength={200}
            required
          />
        )}
        {(!proposal || revising) && (
          <TextAreaField
            control={form.control}
            name="reason"
            label="Основание версии"
            maxLength={2000}
            required
          />
        )}
        <FormActions
          onCancel={onClose}
          submitLabel={revising ? 'Создать редакцию' : 'Сохранить'}
        />
      </Form>
    </Modal>
  );
}
