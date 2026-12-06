import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useController, useForm } from 'react-hook-form';
import { z } from 'zod';
import type { UserWithPasswordResponse } from '../../shared/api/schema';
import { requiredText } from '../../shared/lib/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, TextField } from '../../shared/ui/form';
import { useAccountLevels } from '../auth/accountLevels';
import { USERS_KEY, usersApi } from './api';
import {
  MANAGEMENT_ROLE_REQUIRED,
  hasManagementRole,
  rolesField,
  toRoleAssignments,
} from './roles';
import { RolePicker } from './RolePicker';
import { useRoles } from './useRoles';

const userSchema = (...roles: Parameters<typeof rolesField>) =>
  z.object({
    fullName: requiredText(200).min(2, 'Не короче 2 символов'),
    email: z.email('Неверный email').max(254),
    roles: rolesField(...roles),
  });

type Values = z.infer<ReturnType<typeof userSchema>>;

export function CreateUserModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (result: UserWithPasswordResponse) => void;
}) {
  const roles = useRoles();
  const { canManage } = useAccountLevels();
  const canManageStandard = canManage('STANDARD');
  const queryClient = useQueryClient();
  const form = useForm<Values>({
    resolver: zodResolver(
      userSchema(
        roles,
        (selected) => canManageStandard || hasManagementRole(selected, roles),
      ),
    ),
    defaultValues: { fullName: '', email: '', roles: [] },
  });
  const { field, fieldState } = useController({
    control: form.control,
    name: 'roles',
  });
  const create = useMutation({
    mutationFn: (values: Values) =>
      usersApi.create({
        ...values,
        roles: toRoleAssignments(values.roles, roles),
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
      onCreated(result);
    },
  });

  return (
    <Modal title="Новый пользователь CRM" onClose={onClose}>
      <p className="hint">
        Пароль создаст система. Она покажет его один раз после сохранения.
        {!canManageStandard && ` ${MANAGEMENT_ROLE_REQUIRED}`}
      </p>
      <Form form={form} onSubmit={create.mutateAsync}>
        <TextField
          control={form.control}
          name="fullName"
          label="ФИО"
          required
          maxLength={200}
        />
        <TextField
          control={form.control}
          name="email"
          label="Email"
          type="email"
          required
          maxLength={254}
        />
        <RolePicker
          roles={roles}
          selected={field.value}
          onChange={field.onChange}
          error={fieldState.error?.message}
        />
        <FormActions onCancel={onClose} submitLabel="Создать" />
      </Form>
    </Modal>
  );
}
