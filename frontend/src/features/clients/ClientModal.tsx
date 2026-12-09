import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { ClientResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions } from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { CLIENTS_KEY, clientsApi } from './api';
import { ClientFields } from './ClientFields';
import {
  clientBody,
  clientSchema,
  clientValues,
  type ClientForm,
} from './schema';

/** Создание и правка клиента. Версия защищает от одновременной правки. */
export function ClientModal({
  client,
  onClose,
}: {
  client: ClientResponse | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<ClientForm>({
    resolver: zodResolver(clientSchema),
    defaultValues: clientValues(client),
  });
  const save = useMutation({
    mutationFn: (values: ClientForm) =>
      client
        ? clientsApi.update(client.id, {
            ...clientBody(values),
            version: client.version ?? 0,
          })
        : clientsApi.create(clientBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CLIENTS_KEY });
      toast.success(client ? 'Карточка клиента сохранена' : 'Клиент добавлен');
      onClose();
    },
  });

  return (
    <Modal
      title={client ? 'Изменить клиента' : 'Новый клиент'}
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        <ClientFields control={form.control} exceptId={client?.id} />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
