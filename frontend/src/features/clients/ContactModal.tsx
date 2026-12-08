import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { ContactResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  CheckboxField,
  FieldRow,
  Form,
  FormActions,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { contactsApi } from './api';
import {
  contactBody,
  contactSchema,
  contactValues,
  type ContactForm,
} from './schema';

export function ContactModal({
  clientId,
  contact,
  onClose,
}: {
  clientId: string;
  contact: ContactResponse | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
    defaultValues: contactValues(contact),
  });
  const { control } = form;
  const save = useMutation({
    mutationFn: (values: ContactForm) =>
      contact
        ? contactsApi.update(contact.id, {
            ...contactBody(values),
            version: contact.version,
          })
        : contactsApi.create(clientId, contactBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: contactsApi.key(clientId),
      });
      toast.success(contact ? 'Контакт сохранён' : 'Контакт добавлен');
      onClose();
    },
  });

  return (
    <Modal
      title={contact ? 'Изменить контакт' : 'Новый контакт'}
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField control={control} name="fullName" label="Имя" required />
        <TextField
          control={control}
          name="position"
          label="Должность или комментарий"
        />
        <FieldRow>
          <TextField control={control} name="phone" label="Телефон" />
          <TextField
            control={control}
            name="email"
            label="Email"
            type="email"
          />
        </FieldRow>
        <CheckboxField
          control={control}
          name="isPrimary"
          label="Основной контакт"
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
