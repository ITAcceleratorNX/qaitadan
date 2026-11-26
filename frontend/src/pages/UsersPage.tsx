import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Modal } from '../components/Modal';
import { Select } from '../components/Select';
import { MemberBadge, CRM_ROLE_LABELS } from '../components/MemberBadge';
import {
  CRM_ROLES,
  createUser,
  listUsers,
  updateUserRole,
  type CrmRole,
  type CrmUser,
} from '../api/users';

const emptyForm = {
  fullName: '',
  email: '',
  password: '',
  role: 'SALES' as CrmRole,
};

export function UsersPage() {
  const { canManageUsers, user } = useAuth();
  const [items, setItems] = useState<CrmUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);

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

    setSaving(true);
    try {
      await createUser({
        fullName: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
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

  async function onChangeRole(id: string, role: CrmRole) {
    setRoleBusyId(id);
    setError('');
    try {
      await updateUserRole(id, role);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка смены роли');
    } finally {
      setRoleBusyId(null);
    }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <p className="hint" style={{ margin: 0 }}>
            Пользователи CRM (не исполнители). Создание и смена роли — только
            администратор.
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
                <th>Роль</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <MemberBadge
                      fullName={item.fullName}
                      role={CRM_ROLE_LABELS[item.role] ?? item.role}
                    />
                  </td>
                  <td>{item.email}</td>
                  <td style={{ minWidth: 200 }}>
                    <Select
                      aria-label={`Роль ${item.fullName}`}
                      value={item.role}
                      disabled={roleBusyId === item.id || item.id === user?.id}
                      onChange={(v) => void onChangeRole(item.id, v as CrmRole)}
                      options={CRM_ROLES.map((r) => ({
                        value: r.value,
                        label: r.label,
                      }))}
                    />
                  </td>
                  <td>
                    <span
                      className={`status-pill ${item.isActive ? 'on' : 'off'}`}
                    >
                      {item.isActive ? 'Активен' : 'Выключен'}
                    </span>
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
            <div className="field">
              <label>Роль *</label>
              <Select
                aria-label="Роль пользователя"
                value={form.role}
                onChange={(v) => setForm({ ...form, role: v as CrmRole })}
                options={CRM_ROLES.map((r) => ({
                  value: r.value,
                  label: r.label,
                }))}
              />
            </div>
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
    </div>
  );
}
