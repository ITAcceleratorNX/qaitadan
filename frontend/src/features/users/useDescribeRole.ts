import type { RoleAssignmentResponse } from '../../shared/api/schema';
import { useReferences } from '../references/ReferencesContext';

type HeldRole = Pick<RoleAssignmentResponse, 'name' | 'directionIds'>;

/** «Тимлид: Adwave»; роль, которая действует во всех направлениях, — просто название. */
export function useDescribeRole() {
  const { directions } = useReferences();

  return ({ name, directionIds }: HeldRole) => {
    const names = directions
      .filter(({ id }) => directionIds?.includes(id))
      .map((direction) => direction.name);
    return names.length > 0 ? `${name}: ${names.join(', ')}` : name;
  };
}
