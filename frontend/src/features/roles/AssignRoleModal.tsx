import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  AccountLevel,
  RoleResponse,
  UserWithPasswordResponse,
} from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { useAccountLevels } from '../auth/accountLevels';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { USERS_KEY, usersApi, usersQuery } from '../users/api';
import { roleNames, toRoleAssignments } from '../users/roles';
import { useRoles } from '../users/useRoles';
import { ROLES_KEY } from './api';
import { LEVEL_NAMES, LEVEL_WHO, LevelBadge, compareLevels } from './levels';

type AssignRoleModalProps = {
  role: RoleResponse;
  onClose: () => void;
  onAssigned: (result: UserWithPasswordResponse) => void;
};

const higher = (a: AccountLevel, b: AccountLevel) =>
  compareLevels(a, b) >= 0 ? a : b;

/** «Выдать роль человеку»: роль добавляется к тем, что у него уже есть. */
export function AssignRoleModal({
  role,
  onClose,
  onAssigned,
}: AssignRoleModalProps) {
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const { canManage } = useAccountLevels();
  const { directions } = useReferences();
  const roles = useRoles();
  const { data: users = [] } = useQuery(usersQuery);
  const [userId, setUserId] = useState('');
  const [directionIds, setDirectionIds] = useState<string[]>([]);
  const needsDirections = role.directionMode === 'ON_ASSIGNMENT';

  /** Управлять нужно и прежним уровнем учётной записи, и новым (SEC-15). */
  const allowed = (from: AccountLevel) => {
    const to = higher(from, role.level);
    return (
      canManage(to) &&
      (canManage(from) || (from === 'STANDARD' && to === 'MANAGEMENT'))
    );
  };
  const candidates = users.filter(
    (user) =>
      user.isActive &&
      user.id !== me?.id &&
      !user.roles.some(({ roleId }) => roleId === role.id) &&
      allowed(user.level),
  );
  const target = candidates.find(({ id }) => id === userId);
  const level = target ? higher(target.level, role.level) : role.level;

  const assign = useMutation({
    mutationFn: () => {
      if (!target) throw new Error('Выберите пользователя');
      const held = target.roles.map(({ roleId, directionIds: ids }) => ({
        roleId,
        directionIds: ids,
      }));
      return usersApi.setRoles(
        target.id,
        toRoleAssignments(
          [
            ...held,
            {
              roleId: role.id,
              directionIds: needsDirections ? directionIds : null,
            },
          ],
          roles,
        ),
      );
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
      await queryClient.invalidateQueries({ queryKey: ROLES_KEY });
      onAssigned(result);
    },
  });

  const ready =
    target !== undefined && (!needsDirections || directionIds.length > 0);

  return (
    <Modal title={`Выдать роль «${role.name}»`} onClose={onClose}>
      <div className="field">
        <span className="field-label" id="assign-user">
          Кому *
        </span>
        <Select
          aria-labelledby="assign-user"
          value={userId}
          placeholder={
            candidates.length > 0 ? 'Выберите пользователя' : 'Выдать некому'
          }
          disabled={candidates.length === 0}
          options={candidates.map(({ id, fullName, roles: held }) => ({
            value: id,
            label: `${fullName} · ${roleNames(held) || 'без ролей'}`,
          }))}
          onChange={setUserId}
        />
      </div>
      {needsDirections ? (
        <fieldset className="check-group">
          <legend>В каких направлениях человек работает с этой ролью *</legend>
          {directions
            .filter(({ isActive }) => isActive)
            .map(({ id, name }) => (
              <label key={id} className="check-line">
                <input
                  type="checkbox"
                  checked={directionIds.includes(id)}
                  onChange={(event) => {
                    setDirectionIds((current) =>
                      event.target.checked
                        ? [...current, id]
                        : current.filter((other) => other !== id),
                    );
                  }}
                />
                {name}
              </label>
            ))}
        </fieldset>
      ) : (
        <p className="hint">
          {role.directionMode === 'ALL'
            ? 'Роль действует во всех направлениях.'
            : 'Направления задаёт сама роль.'}
        </p>
      )}
      <p className="role-level-line">
        Уровень учётной записи: <LevelBadge level={level} /> {LEVEL_WHO[level]}
      </p>
      {target && compareLevels(level, target.level) > 0 && (
        <p className="warning-note">
          Уровень повысится: «{LEVEL_NAMES[target.level]}» → «
          {LEVEL_NAMES[level]}». Пароль и сессии сбросятся, человек получит
          одноразовый пароль.
        </p>
      )}
      <ErrorBanner error={assign.error} />
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Отмена
        </Button>
        <Button
          disabled={!ready}
          loading={assign.isPending}
          onClick={() => {
            assign.mutate();
          }}
        >
          Выдать
        </Button>
      </div>
    </Modal>
  );
}
