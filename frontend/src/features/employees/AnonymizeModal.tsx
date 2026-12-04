import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { EmployeeResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  CheckboxField,
  Form,
  FormActions,
  TextAreaField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { EMPLOYEES_KEY, employeesApi } from './api';
import { anonymizeSchema, type AnonymizeForm } from './schema';

export function AnonymizeModal({
  employee,
  onClose,
}: {
  employee: EmployeeResponse;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<AnonymizeForm>({
    resolver: zodResolver(anonymizeSchema),
    defaultValues: { reason: '', confirmed: false },
  });
  const save = useMutation({
    mutationFn: ({ reason }: AnonymizeForm) =>
      employeesApi.anonymize(employee.id, reason.trim()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: EMPLOYEES_KEY });
      toast.success('Личные данные сотрудника стёрты');
      onClose();
    },
  });

  return (
    <Modal title={`Обезличить: ${employee.fullName}`} onClose={onClose}>
      <p className="hint">
        Делайте это только по запросу самого человека. ФИО, контакты, заметки,
        ссылка на согласие и связь с учётной записью будут стёрты в карточке и в
        журнале. Условия оплаты и начисления останутся. Сама учётная запись,
        если она была, не изменится.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание, например «Заявление от 01.12.2026, № 4». Без персональных данных: эта запись останется"
          required
          maxLength={500}
        />
        <CheckboxField
          control={form.control}
          name="confirmed"
          label="Понимаю, что данные нельзя будет восстановить"
        />
        <FormActions onCancel={onClose} submitLabel="Обезличить" danger />
      </Form>
    </Modal>
  );
}
