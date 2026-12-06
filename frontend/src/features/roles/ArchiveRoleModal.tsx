import { useQueryClient } from '@tanstack/react-query';
import type { RoleResponse } from '../../shared/api/schema';
import { useToast } from '../../shared/ui/Toast';
import { ROLES_KEY, rolesApi } from './api';
import { ReasonModal } from './ReasonModal';

/**
 * Архив роли и восстановление (решение ПМ №34: роли не удаляются). Роль в архиве нельзя
 * выдать, а у кого она есть — у тех остаётся.
 */
export function ArchiveRoleModal({
  role,
  onClose,
}: {
  role: RoleResponse;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const archive = role.isActive;

  async function confirm(reason: string) {
    const saved = await (archive
      ? rolesApi.archive(role.id, reason)
      : rolesApi.restore(role.id, reason));
    await queryClient.invalidateQueries({ queryKey: ROLES_KEY });
    onClose();
    toast.success(
      archive
        ? `Роль «${saved.name}» в архиве: выдать её нельзя, у кого она есть — останется.`
        : `Роль «${saved.name}» восстановлена: её снова можно выдавать.`,
    );
  }

  return (
    <ReasonModal
      title={
        archive
          ? `Роль «${role.name}» в архив?`
          : `Восстановить роль «${role.name}»?`
      }
      message={
        archive
          ? 'Роль больше нельзя будет выдать. У кого она есть, у тех останется вместе с правами, пока её не снимут.'
          : 'Роль снова можно будет выдавать.'
      }
      confirmLabel={archive ? 'В архив' : 'Восстановить'}
      danger={archive}
      onConfirm={confirm}
      onClose={onClose}
    />
  );
}
