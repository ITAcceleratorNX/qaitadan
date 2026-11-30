import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Modal } from '../components/Modal';
import { MemberBadge } from '../components/MemberBadge';
import { RolePicker } from '../components/RolePicker';
import {
  createUser,
  listUsers,
  setUserRoles,
  type CrmUser,
} from '../api/users';

const emptyForm = {
  fullName: '',
  email: '',
  password: '',
  roles: [] as string[],
};

export function UsersPage() {
  const { can, roleNames, roles, user } = useAuth();
  const canManageUsers = can('users.manage');
  const canGrantPrivileged = can('users.grant_privileged');
  const [items, setItems] = useState<CrmUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<CrmUser | null>(null);
  const [editingRoles, setEditingRoles] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listUsers();
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canManageUsers) return;
    void load();
  }, [canManageUsers, load]);

  if (!canManageUsers) {
    return <Navigate to="/directories/services" replace />;
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    if (!form.fullName.trim()) return setFormError('Укажите ФИО');
    if (!form.email.trim()) return setFormError('Укажите email');
    if (form.password.length < 8) {
      return setFormError('Пароль не короче 8 символов');
    }
    if (form.roles.length === 0) {
      return setFormError('Выберите хотя бы одну роль');
    }

    setSaving(true);
    try {
      await createUser({
        fullName: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        roles: form.roles,
      });
      setModalOpen(false);
      setForm(emptyForm);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка создания');
    } finally {
      setSaving(false);
    }
  }

  /** Учётную запись с доступом к деньгам меняет только тот, кто выдаёт такие роли */
  function isLocked(target: CrmUser) {
    return (
      !canGrantPrivileged &&
      roles.some((r) => r.privileged && target.roles.includes(r.code))
    );
  }

  function openRoles(target: CrmUser) {
    setEditing(target);
    setEditingRoles(target.roles);
    setFormError('');
  }

  async function onSaveRoles(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setFormError('');
    if (editingRoles.length === 0) {
      return setFormError('Выберите хотя бы одну роль');
    }

    setSaving(true);
    try {
      await setUserRoles(editing.id, editingRoles);
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка смены ролей');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <p className="hint" style={{ margin: 0 }}>
            Учётные записи CRM. У пользователя может быть несколько ролей, их
            права объединяются. Собственные роли изменить нельзя. Роли с
            доступом к деньгам выдают только CEO и операционный директор.
          </p>
        </div>
        <button
          className="btn"
          type="button"
          onClick={() => {
            setForm(emptyForm);
            setFormError('');
            setModalOpen(true);
          }}
        >
          + Пользователь
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <div className="state">Загрузка…</div>
      ) : items.length === 0 ? (
        <div className="state">Пользователи не найдены</div>
      ) : (
        <div className="list-panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>Пользователь</th>
                <th>Email</th>
                <th>Роли</th>
                <th>Статус</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <MemberBadge fullName={item.fullName} />
                  </td>
                  <td>{item.email}</td>
                  <td>
                    <div className="chip-list">
                      {item.roles.map((code) => (
                        <span className="chip" key={code}>
                          {roleNames([code])}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`status-pill ${item.isActive ? 'on' : 'off'}`}
                    >
                      {item.isActive ? 'Активен' : 'Выключен'}
                    </span>
                  </td>
                  <td className="actions-cell">
                    {item.id !== user?.id && isLocked(item) && (
                      <span
                        className="muted-note"
                        title="Роли этой учётной записи меняет только CEO или операционный директор"
                      >
                        Меняет CEO / опер. директор
                      </span>
                    )}
                    {item.id !== user?.id && !isLocked(item) && (
                      <button
                        className="btn btn-ghost"
                        type="button"
                        onClick={() => openRoles(item)}
                      >
                        Изменить роли
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <Modal
          title="Новый пользователь CRM"
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={onCreate}>
            <div className="field">
              <label>ФИО *</label>
              <input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label>Email *</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label>Пароль * (мин. 8)</label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                minLength={8}
                required
              />
            </div>
            <RolePicker
              roles={roles}
              selected={form.roles}
              canGrantPrivileged={canGrantPrivileged}
              onChange={(next) => setForm({ ...form, roles: next })}
            />
            {formError && <div className="field-error">{formError}</div>}
            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setModalOpen(false)}
              >
                Отмена
              </button>
              <button className="btn" type="submit" disabled={saving}>
                {saving ? 'Создание…' : 'Создать'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal
          title={`Роли: ${editing.fullName}`}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={onSaveRoles}>
            <p className="hint">Новые права начнут действовать сразу.</p>
            <RolePicker
              roles={roles}
              selected={editingRoles}
              canGrantPrivileged={canGrantPrivileged}
              onChange={setEditingRoles}
            />
            {formError && <div className="field-error">{formError}</div>}
            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setEditing(null)}
              >
                Отмена
              </button>
              <button className="btn" type="submit" disabled={saving}>
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
