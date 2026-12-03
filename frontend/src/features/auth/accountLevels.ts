import type {
  ManagedUserResponse,
  RoleAssignmentResponse,
  RoleInfoResponse,
} from '../../shared/api/schema';
import { useAuth, type Permission } from './AuthContext';

type AccountLevel = ManagedUserResponse['level'];

/** Подсказка вместо недоступного действия: кто может его выполнить. */
export const LEVEL_HINTS: Record<RoleInfoResponse['level'], string> = {
  STANDARD: 'Управляет администратор',
  MANAGEMENT: 'Управляют CEO и операционный директор',
  SERVER: 'Управляют только командой на сервере',
  CLOSED: 'Доступ этой роли ещё не согласован',
};

/** Уровнем SERVER через интерфейс не управляет никто. */
const LEVEL_PERMISSIONS: Record<AccountLevel, Permission | null> = {
  STANDARD: 'users.manage.standard',
  MANAGEMENT: 'users.manage.management',
  SERVER: null,
};

/**
 * Какие действия показать в разделе «Пользователи». Сами права проверяет backend:
 * действует самый строгий уровень из старых и новых ролей.
 */
export function useAccountLevels() {
  const { can, roles } = useAuth();

  const canManage = (level: AccountLevel) => {
    const permission = LEVEL_PERMISSIONS[level];
    return permission !== null && can(permission);
  };

  return {
    canManage,
    /** Обычной учётной записи роль MANAGEMENT выдаёт и тот, кто сам ею не управляет. */
    canChangeRoles: (level: AccountLevel) =>
      canManage(level) || (level === 'STANDARD' && canManage('MANAGEMENT')),
    hasManagementRole: (assignments: RoleAssignmentResponse[]) =>
      roles.some(
        ({ code, level }) =>
          level === 'MANAGEMENT' &&
          assignments.some(({ role }) => role === code),
      ),
  };
}
