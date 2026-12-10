import { useAuth, type Permission, type Scope } from './AuthContext';

/** Кнопка учитывает направление и подтверждённую область конкретной записи. */
export function useRecordPermission() {
  const { user } = useAuth();
  return (
    permission: Permission,
    record: { directionId?: string | null; responsibleUserId?: string | null },
    matches: Partial<Record<Scope, boolean>> = {},
  ) =>
    user?.grants.some(
      (grant) =>
        grant.permission === permission &&
        (grant.directionIds === null ||
          record.directionId == null ||
          grant.directionIds.includes(record.directionId)) &&
        (grant.scope === 'ALL' ||
          matches[grant.scope] === true ||
          (grant.scope === 'RESPONSIBLE' &&
            record.responsibleUserId === user.id)),
    ) ?? false;
}
