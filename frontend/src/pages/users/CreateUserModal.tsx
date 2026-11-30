import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { createUser, type UserWithPassword } from '../../api/users';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { RolePicker } from '../../components/RolePicker';

type CreateUserModalProps = {
  onClose: () => void;
  onCreated: (result: UserWithPassword) => void;
};

export function CreateUserModal({ onClose, onCreated }: CreateUserModalProps) {
  const { can, roles } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) return setError('Укажите ФИО');
    if (!email.trim()) return setError('Укажите email');
    if (selected.length === 0) return setError('Выберите хотя бы одну роль');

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
            {saving ? 'Создание…' : 'Создать'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
