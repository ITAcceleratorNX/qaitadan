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
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../../shared/ui/Toast';
import { USERS_KEY, usersApi } from './api';
import { MANAGEMENT_ROLE_REQUIRED, rolesField } from './roles';
import { RolePicker } from './RolePicker';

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
  const { roles } = useAuth();
  const { canManage, hasManagementRole } = useAccountLevels();
  const toast = useToast();
  const queryClient = useQueryClient();
  const needsManagementRole = !canManage(user.level);
  const form = useForm<Values>({
    resolver: zodResolver(
      rolesSchema(
        roles,
        (selected) => !needsManagementRole || hasManagementRole(selected),
      ),
    ),
    defaultValues: { roles: user.roles },
  });
  const { field, fieldState } = useController({
    control: form.control,
    name: 'roles',
  });
  const save = useMutation({
    mutationFn: (values: Values) => usersApi.setRoles(user.id, values.roles),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
      toast.success('Роли сохранены');
      onSaved(result);
    },
  });

  // Через интерфейс уровень может повыситься только так: роли SERVER выдаёт команда
  const willResetPassword =
    user.level === 'STANDARD' && hasManagementRole(field.value);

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
          selected={field.value}
          current={user.roles}
          onChange={field.onChange}
          error={fieldState.error?.message}
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
