import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import type { Direction } from '../../api/directories';
import {
  setUserRoles,
  type CrmUser,
  type RoleAssignment,
  type UserWithPassword,
} from '../../api/users';
import { useAccountLevels } from '../../auth/accountLevels';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { RolePicker } from '../../components/RolePicker';
import { MANAGEMENT_ROLE_REQUIRED, validateRoles } from './validateRoles';

type EditRolesModalProps = {
  directions: Direction[];
  user: CrmUser;
  onClose: () => void;
  onSaved: (result: UserWithPassword) => void;
};

export function EditRolesModal({
  directions,
  user,
  onClose,
  onSaved,
}: EditRolesModalProps) {
  const { roles } = useAuth();
  const { canManage, hasManagementRole } = useAccountLevels();
  const [selected, setSelected] = useState(user.roles);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Через интерфейс уровень может повыситься только так: роли SERVER выдаёт команда
  const willResetPassword =
    user.level === 'STANDARD' && hasManagementRole(selected);
  const needsManagementRole = !canManage(user.level);

  function onRolesChange(next: RoleAssignment[]) {
    setError('');
    setSelected(next);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const rolesError = validateRoles(selected, roles);
    if (rolesError) return setError(rolesError);
    if (needsManagementRole && !hasManagementRole(selected)) {
      return setError(MANAGEMENT_ROLE_REQUIRED);
    }

    setSaving(true);
    try {
      onSaved(await setUserRoles(user.id, selected));
    } catch (err) {
      setError(errorMessage(err, 'Ошибка смены ролей'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={`Роли: ${user.fullName}`} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <p className="hint">
          {willResetPassword
            ? 'Эта роль открывает доступ к деньгам. Прежний пароль перестанет действовать, все сессии завершатся. Новый одноразовый пароль появится после сохранения.'
            : needsManagementRole
              ? MANAGEMENT_ROLE_REQUIRED
              : 'Новые права начнут действовать сразу.'}
        </p>
        <RolePicker
          directions={directions}
          selected={selected}
          current={user.roles}
          onChange={onRolesChange}
        />
        {error && <div className="field-error">{error}</div>}
        <div className="modal-actions">
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Отмена
          </button>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? 'Сохранение…' : 'Сохранить'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
