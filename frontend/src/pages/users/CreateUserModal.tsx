import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import type { Direction } from '../../api/directories';
import {
  createUser,
  type RoleAssignment,
  type UserWithPassword,
} from '../../api/users';
import { useAccountLevels } from '../../auth/accountLevels';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { RolePicker } from '../../components/RolePicker';
import { MANAGEMENT_ROLE_REQUIRED, validateRoles } from './validateRoles';

type CreateUserModalProps = {
  directions: Direction[];
  onClose: () => void;
  onCreated: (result: UserWithPassword) => void;
};

export function CreateUserModal({
  directions,
  onClose,
  onCreated,
}: CreateUserModalProps) {
  const { roles } = useAuth();
  const { canManage, hasManagementRole } = useAccountLevels();
  const canManageStandard = canManage('STANDARD');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [selected, setSelected] = useState<RoleAssignment[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function onRolesChange(next: RoleAssignment[]) {
    setError('');
    setSelected(next);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) return setError('Укажите ФИО');
    if (!email.trim()) return setError('Укажите email');
    const rolesError = validateRoles(selected, roles);
    if (rolesError) return setError(rolesError);
    if (!canManageStandard && !hasManagementRole(selected)) {
      return setError(MANAGEMENT_ROLE_REQUIRED);
    }

    setSaving(true);
    try {
      onCreated(
        await createUser({
          fullName: fullName.trim(),
          email: email.trim(),
          roles: selected,
        }),
      );
    } catch (err) {
      setError(errorMessage(err, 'Ошибка создания'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Новый пользователь CRM" onClose={onClose}>
      <p className="hint">
        Пароль создаст система. Она покажет его один раз после сохранения.
        {!canManageStandard && ` ${MANAGEMENT_ROLE_REQUIRED}`}
      </p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="user-name">ФИО *</label>
          <input
            id="user-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="user-email">Email *</label>
          <input
            id="user-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <RolePicker
          directions={directions}
          selected={selected}
          onChange={onRolesChange}
        />
        {error && <div className="field-error">{error}</div>}
        <div className="modal-actions">
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Отмена
          </button>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? 'Создание…' : 'Создать'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
