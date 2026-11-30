import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import {
  setUserRoles,
  type CrmUser,
  type UserWithPassword,
} from '../../api/users';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { RolePicker } from '../../components/RolePicker';

type EditRolesModalProps = {
  user: CrmUser;
  onClose: () => void;
  onSaved: (result: UserWithPassword) => void;
};

export function EditRolesModal({
  user,
  onClose,
  onSaved,
}: EditRolesModalProps) {
  const { can, roles } = useAuth();
  const [selected, setSelected] = useState(user.roles);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const hasPrivileged = (codes: string[]) =>
    roles.some((r) => r.privileged && codes.includes(r.code));
  const willResetPassword =
    !hasPrivileged(user.roles) && hasPrivileged(selected);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (selected.length === 0) return setError('Выберите хотя бы одну роль');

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
            ? 'Это первая роль с доступом к деньгам. Прежний пароль перестанет действовать, все сессии завершатся. Новый одноразовый пароль появится после сохранения.'
            : 'Новые права начнут действовать сразу.'}
        </p>
        <RolePicker
          roles={roles}
          selected={selected}
          canGrantPrivileged={can('users.grant_privileged')}
          onChange={setSelected}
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
