import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useController, useForm } from 'react-hook-form';
import { z } from 'zod';
import type {
  ManagedUserResponse,
  UserWithPasswordResponse,
} from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions } from '../../shared/ui/form';
import { useAccountLevels } from '../auth/accountLevels';
import { useToast } from '../../shared/ui/Toast';
import { USERS_KEY, usersApi } from './api';
import {
  MANAGEMENT_ROLE_REQUIRED,
  hasManagementRole,
  rolesField,
  toRoleAssignments,
} from './roles';
import { RolePicker } from './RolePicker';
import { useRoles } from './useRoles';

const rolesSchema = (...roles: Parameters<typeof rolesField>) =>
  z.object({ roles: rolesField(...roles) });

type Values = z.infer<ReturnType<typeof rolesSchema>>;

export function EditRolesModal({
  user,
  onClose,
  onSaved,
}: {
  user: ManagedUserResponse;
  onClose: () => void;
  onSaved: (result: UserWithPasswordResponse) => void;
}) {
  const roles = useRoles();
  const { canManage } = useAccountLevels();
  const toast = useToast();
  const queryClient = useQueryClient();
  const needsManagementRole = !canManage(user.level);
  const current = user.roles.map(({ roleId, directionIds }) => ({
    roleId,
    directionIds,
  }));
  const form = useForm<Values>({
    resolver: zodResolver(
      rolesSchema(
        roles,
        (selected) =>
          !needsManagementRole || hasManagementRole(selected, roles),
      ),
    ),
    defaultValues: { roles: current },
  });
  const { field, fieldState } = useController({
    control: form.control,
    name: 'roles',
  });
  const save = useMutation({
    mutationFn: (values: Values) =>
      usersApi.setRoles(user.id, toRoleAssignments(values.roles, roles)),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
      toast.success('Роли сохранены');
      onSaved(result);
    },
  });

  // Через интерфейс уровень может повыситься только так: роли SERVER выдаёт команда
  const willResetPassword =
    user.level === 'STANDARD' && hasManagementRole(field.value, roles);

  return (
    <Modal title={`Роли: ${user.fullName}`} onClose={onClose}>
      <p className="hint">
        {willResetPassword
          ? 'Эта роль открывает доступ к деньгам. Прежний пароль перестанет действовать, все сессии завершатся. Новый одноразовый пароль появится после сохранения.'
          : needsManagementRole
            ? MANAGEMENT_ROLE_REQUIRED
            : 'Новые права начнут действовать сразу.'}
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <RolePicker
          roles={roles}
          selected={field.value}
          current={current}
          onChange={field.onChange}
          error={fieldState.error?.message}
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
