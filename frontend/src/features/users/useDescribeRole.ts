import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import type { RoleAssignment } from './api';

/** «Тимлид: Adwave»; роль, которая действует во всех направлениях, — просто название. */
export function useDescribeRole() {
  const { roleNames } = useAuth();
  const { directions } = useReferences();

  return ({ role, directionIds }: RoleAssignment) => {
    const names = directions
      .filter(({ id }) => directionIds?.includes(id))
      .map(({ name }) => name);
    const roleName = roleNames([role]);
    return names.length > 0 ? `${roleName}: ${names.join(', ')}` : roleName;
  };
}
