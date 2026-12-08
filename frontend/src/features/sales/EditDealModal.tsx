import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../shared/ui/Modal';
import {
  DateField,
  DecimalField,
  FieldRow,
  Form,
  FormActions,
  SelectField,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { useAuth } from '../auth/AuthContext';
import { contactsApi } from '../clients/api';
import { useReferences } from '../references/ReferencesContext';
import { dealsApi } from './api';
import { dealBody, dealSchema, dealValues, type DealForm } from './schema';
import { needsDirection, type DealStage } from './stages';
import { useRefreshDeals, type DealModalProps } from './useRefreshDeals';

/** Правка сделки на 1.1–1.7. Сумму согласованного КП вручную не меняют. */
export function EditDealModal({ deal, onClose }: DealModalProps) {
  const { can } = useAuth();
  const { ownDirections, directions } = useReferences();
  const toast = useToast();
  const refresh = useRefreshDeals();
  const clientId = deal.clientId ?? '';
  const amountLocked = Boolean(deal.approvedProposalId);
  const { data: contacts = [] } = useQuery({
    queryKey: contactsApi.key(clientId),
    queryFn: ({ signal }) => contactsApi.list(clientId, signal),
    enabled: !!clientId && can('client.read'),
  });
  const form = useForm<DealForm>({
    resolver: zodResolver(dealSchema),
    defaultValues: dealValues(deal),
  });
  const { control } = form;
  const save = useMutation({
    mutationFn: (values: DealForm) =>
      dealsApi.update(deal.id, {
        ...dealBody(values, clientId, !amountLocked),
        version: deal.version ?? 0,
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Сделка сохранена');
      onClose();
    },
  });
  const current = directions.find(({ id }) => id === deal.directionId);
  const directionOptions = [
    ...(needsDirection(deal.stage as DealStage)
      ? []
      : [{ value: '', label: 'Определится при расчёте' }]),
    ...ownDirections.map(({ id, name }) => ({ value: id, label: name })),
    ...(current && !ownDirections.includes(current)
      ? [{ value: current.id, label: current.name }]
      : []),
  ];
  return (
    <Modal title="Изменить сделку" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={control}
          name="title"
          label="Название или тема"
          required
        />
        <FieldRow>
          <SelectField
            control={control}
            name="directionId"
            label="Направление"
            options={directionOptions}
          />
          <SelectField
            control={control}
            name="contactId"
            label="Контакт"
            options={[
              { value: '', label: 'Без контакта' },
              ...contacts
                .filter(({ isActive, id }) => isActive || id === deal.contactId)
                .map(({ id, fullName }) => ({ value: id, label: fullName })),
            ]}
          />
        </FieldRow>
        <FieldRow>
          <DecimalField
            control={control}
            name="amount"
            label="Сумма, KZT"
            disabled={amountLocked}
          />
          <DateField
            control={control}
            name="expectedCloseOn"
            label="Ожидаемая дата закрытия"
          />
        </FieldRow>
        {amountLocked && (
          <p className="hint">Сумма взята из согласованного финального КП.</p>
        )}
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
