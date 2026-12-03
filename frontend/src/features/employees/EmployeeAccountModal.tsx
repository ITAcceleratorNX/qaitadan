import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type {
  AssigneeResponse,
  EmployeeResponse,
} from '../../shared/api/schema';
import { orNull } from '../../shared/lib/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, SelectField } from '../../shared/ui/form';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../../shared/ui/Toast';
import { EMPLOYEES_KEY, employeesApi } from './api';

/** Связь карточки с учётной записью меняет только тот, у кого compensation.write (SEC-15). */
export function EmployeeAccountModal({
  employee,
  assignees,
  onClose,
}: {
  employee: EmployeeResponse;
  assignees: AssigneeResponse[];
  onClose: () => void;
}) {
  const { roleNames } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { account } = employee;
  const form = useForm({ defaultValues: { userId: account?.id ?? '' } });
  const save = useMutation({
    mutationFn: ({ userId }: { userId: string }) =>
      employeesApi.setAccount(employee.id, orNull(userId), employee.version),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: EMPLOYEES_KEY });
      toast.success('Связь с учётной записью сохранена');
      onClose();
    },
  });

  return (
    <Modal title={`Учётная запись: ${employee.fullName}`} onClose={onClose}>
      <p className="hint">
        Пользователь увидит данные этого сотрудника как свои: начисления, а РОП
        — и условия оплаты. Проверьте, что это один и тот же человек. Изменение
        попадёт в журнал доступов.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="userId"
          label="Учётная запись"
          options={[
            { value: '', label: 'Не связана' },
            ...(account && !assignees.some(({ id }) => id === account.id)
              ? [{ value: account.id, label: `${account.fullName} (отключён)` }]
              : []),
            ...assignees.map(({ id, fullName, email, roles }) => ({
              value: id,
              label: `${fullName} · ${roleNames(roles)} · ${email}`,
            })),
          ]}
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
