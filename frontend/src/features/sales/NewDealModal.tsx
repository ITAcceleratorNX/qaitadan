import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import type { DealResponse } from '../../shared/api/schema';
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
import { CLIENTS_KEY, activeClientsQuery, contactsApi } from '../clients/api';
import { SimilarClients } from '../clients/ClientFields';
import { useReferences } from '../references/ReferencesContext';
import { DEALS_KEY, dealsApi } from './api';
import {
  dealBody,
  newClientDealBody,
  newDealSchema,
  newDealValues,
  type NewDealForm,
} from './schema';

/**
 * Новая заявка (этап 1.1): существующий доступный клиент или новый. Реквизиты для заявки
 * не нужны. Направление можно выбрать позже, но не позже расчёта проекта (1.4).
 */
export function NewDealModal({
  onCreated,
  onClose,
}: {
  onCreated: (deal: DealResponse) => void;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const { ownDirections, directionId, options } = useReferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<NewDealForm>({
    resolver: zodResolver(newDealSchema),
    defaultValues: newDealValues(directionId),
  });
  const { control } = form;
  const [clientMode, clientId, newName, newBin] = useWatch({
    control,
    name: ['clientMode', 'clientId', 'client.name', 'client.binIin'],
  });
  const { data: clients = [] } = useQuery(activeClientsQuery);
  const { data: contacts = [] } = useQuery({
    queryKey: contactsApi.key(clientId),
    queryFn: ({ signal }) => contactsApi.list(clientId, signal),
    enabled: clientMode === 'existing' && !!clientId && can('client.read'),
  });
  const save = useMutation({
    mutationFn: (values: NewDealForm) =>
      values.clientMode === 'new'
        ? dealsApi.createWithClient(newClientDealBody(values))
        : dealsApi.create(dealBody(values, values.clientId, true)),
    onSuccess: async (deal) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: DEALS_KEY }),
        queryClient.invalidateQueries({ queryKey: CLIENTS_KEY }),
      ]);
      toast.success(`Заявка №${String(deal.number)} создана`);
      onCreated(deal);
    },
  });

  return (
    <Modal title="Новая заявка" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={control}
          name="title"
          label="Название или тема"
          placeholder="Например, SMM на квартал"
          required
        />
        <SelectField
          control={control}
          name="clientMode"
          label="Клиент"
          options={[
            { value: 'existing', label: 'Выбрать из клиентской базы' },
            ...(can('client.write')
              ? [{ value: 'new', label: 'Новый клиент' }]
              : []),
          ]}
        />
        {clientMode === 'existing' ? (
          <>
            <SelectField
              control={control}
              name="clientId"
              label="Клиент из базы"
              required
              placeholder={
                clients.length ? 'Выберите клиента' : 'Доступных клиентов нет'
              }
              options={clients.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
              onSelect={() => {
                form.setValue('contactId', '');
              }}
            />
            {contacts.length > 0 && (
              <SelectField
                control={control}
                name="contactId"
                label="Контакт"
                options={[
                  { value: '', label: 'Без контакта' },
                  ...contacts
                    .filter(({ isActive }) => isActive)
                    .map(({ id, fullName }) => ({
                      value: id,
                      label: fullName,
                    })),
                ]}
              />
            )}
          </>
        ) : (
          <>
            <FieldRow>
              <TextField
                control={control}
                name="client.name"
                label="Название или ФИО клиента"
                required
              />
              <SelectField
                control={control}
                name="client.type"
                label="Тип клиента"
                required
                options={options('clientType')}
              />
            </FieldRow>
            <SimilarClients name={newName} binIin={newBin} />
          </>
        )}
        <FieldRow>
          <SelectField
            control={control}
            name="directionId"
            label="Направление"
            options={[
              { value: '', label: 'Определится при расчёте' },
              ...ownDirections.map(({ id, name }) => ({
                value: id,
                label: name,
              })),
            ]}
          />
          <DecimalField
            control={control}
            name="amount"
            label="Предварительная сумма, KZT"
          />
        </FieldRow>
        <DateField
          control={control}
          name="expectedCloseOn"
          label="Ожидаемая дата закрытия"
        />
        <FormActions onCancel={onClose} submitLabel="Создать заявку" />
      </Form>
    </Modal>
  );
}
