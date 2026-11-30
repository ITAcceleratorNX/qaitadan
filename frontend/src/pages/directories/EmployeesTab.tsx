import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '../../api/client';
import {
  archiveEmployee,
  createEmployee,
  listAssignees,
  listEmployees,
  listSpecializations,
  restoreEmployee,
  updateEmployee,
  type Assignee,
  type Employee,
  type StatusFilter,
} from '../../api/directories';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { Select } from '../../components/Select';
import { MemberBadge } from '../../components/MemberBadge';

const emptyForm = {
  fullName: '',
  category: 'STAFF' as 'STAFF' | 'FREELANCER',
  specializationsText: '',
  baseRate: '',
  rateUnit: 'месяц',
  position: '',
  email: '',
  phone: '',
  notes: '',
  managerUserId: '',
};

export function EmployeesTab() {
  const { can, roleNames } = useAuth();
  const canManageDirectories = can('employees.write');
  const canWriteRate = can('compensation.write');
  const showRates = can('compensation.read');
  const showContacts = can('employees.contacts.read');
  const [items, setItems] = useState<Employee[]>([]);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [category, setCategory] = useState<'STAFF' | 'FREELANCER' | 'ALL'>(
    'ALL',
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listEmployees({
        q,
        status,
        category: category === 'ALL' ? undefined : category,
      });
      setItems(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, [q, status, category]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canManageDirectories) return;
    void listAssignees()
      .then((data) => setAssignees(data.items))
      .catch(() => setAssignees([]));
  }, [canManageDirectories]);

  async function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    const specs = await listSpecializations();
    setSuggestions(specs.items.map((s) => s.name));
    setModalOpen(true);
  }

  async function openEdit(employee: Employee) {
    setEditing(employee);
    setForm({
      fullName: employee.fullName,
      category: employee.category,
      specializationsText: employee.specializations
        .map((s) => s.name)
        .join(', '),
      baseRate: employee.baseRate ?? '',
      rateUnit: employee.rateUnit ?? '',
      position: employee.position ?? '',
      email: employee.email ?? '',
      phone: employee.phone ?? '',
      notes: employee.notes ?? '',
      managerUserId: employee.managerUserId ?? '',
    });
    setFormError('');
    const specs = await listSpecializations();
    setSuggestions(specs.items.map((s) => s.name));
    setModalOpen(true);
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const rate = Number(form.baseRate);
    const specs = form.specializationsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!form.fullName.trim()) return setFormError('Укажите ФИО');
    if (specs.length === 0) {
      return setFormError('Укажите хотя бы одну специализацию');
    }
    if (canWriteRate) {
      if (!form.rateUnit.trim()) {
        return setFormError('Укажите единицу ставки');
      }
      if (!form.baseRate.trim() || Number.isNaN(rate) || rate < 0) {
        return setFormError('Укажите ставку: 0 или больше');
      }
    }

    setSaving(true);
    try {
      const body = {
        fullName: form.fullName.trim(),
        category: form.category,
        specializations: specs,
        // Без права на ставку её не отправляем, чтобы не затереть скрытое значение
        ...(canWriteRate
          ? { baseRate: rate, rateUnit: form.rateUnit.trim() }
          : {}),
        position: form.position.trim() || undefined,
        email: form.email.trim() || undefined,
        phone: form.phone.trim() || undefined,
        notes: form.notes.trim() || undefined,
        managerUserId: form.managerUserId || null,
      };
      if (editing) await updateEmployee(editing.id, body);
      else await createEmployee(body);
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  }

  async function onArchive(employee: Employee) {
    if (!confirm(`Архивировать сотрудника «${employee.fullName}»?`)) return;
    try {
      await archiveEmployee(employee.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка архивации');
    }
  }

  async function onRestore(employee: Employee) {
    try {
      await restoreEmployee(employee.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка восстановления');
    }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <input
            className="search"
            placeholder="Поиск по сотрудникам"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Select
            aria-label="Статус"
            value={status}
            onChange={(v) => setStatus(v as StatusFilter)}
            options={[
              { value: 'active', label: 'Активные' },
              { value: 'archived', label: 'Архив' },
              { value: 'all', label: 'Все' },
            ]}
          />
          <Select
            aria-label="Категория сотрудников"
            value={category}
            onChange={(v) => setCategory(v as 'STAFF' | 'FREELANCER' | 'ALL')}
            options={[
              { value: 'ALL', label: 'Все категории' },
              { value: 'STAFF', label: 'Штатные' },
              { value: 'FREELANCER', label: 'Фрилансеры' },
            ]}
          />
        </div>
        {canManageDirectories && (
          <button
            className="btn"
            type="button"
            onClick={() => void openCreate()}
          >
            + Сотрудник
          </button>
        )}
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <div className="state">Загрузка…</div>
      ) : items.length === 0 ? (
        <div className="state">Сотрудники не найдены</div>
      ) : (
        <div className="list-panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>ФИО</th>
                <th>Категория</th>
                <th>Специализации</th>
                {showContacts && <th>Контакты</th>}
                {showRates && <th>Ставка</th>}
                <th>Ответственный</th>
                <th>Статус</th>
                {canManageDirectories && <th />}
              </tr>
            </thead>
            <tbody>
              {items.map((employee) => (
                <tr
                  key={employee.id}
                  className={employee.isActive ? '' : 'is-archived'}
                >
                  <td>
                    <MemberBadge
                      fullName={employee.fullName}
                      role={
                        employee.position ||
                        (employee.category === 'STAFF'
                          ? 'Штатный'
                          : 'Фрилансер')
                      }
                    />
                  </td>
                  <td>
                    {employee.category === 'STAFF' ? 'Штатный' : 'Фрилансер'}
                  </td>
                  <td>
                    <div className="chip-list">
                      {employee.specializations.map((s) => (
                        <span className="chip" key={s.id}>
                          {s.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  {showContacts && (
                    <td>
                      {employee.phone && <div>{employee.phone}</div>}
                      {employee.email && <div>{employee.email}</div>}
                      {!employee.phone && !employee.email && '—'}
                    </td>
                  )}
                  {showRates && (
                    <td>
                      {employee.baseRate === null
                        ? '—'
                        : `${formatMoney(employee.baseRate)} / ${employee.rateUnit}`}
                    </td>
                  )}
                  <td>
                    {employee.managerUser ? (
                      <MemberBadge fullName={employee.managerUser.fullName} />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <span
                      className={`status-pill ${employee.isActive ? 'on' : 'off'}`}
                    >
                      {employee.isActive ? 'Активен' : 'Архив'}
                    </span>
                  </td>
                  {canManageDirectories && (
                    <td className="actions-cell">
                      <div className="actions-stack">
                        <button
                          className="btn btn-ghost"
                          type="button"
                          onClick={() => void openEdit(employee)}
                        >
                          Изменить
                        </button>
                        {employee.isActive ? (
                          <button
                            className="btn btn-ghost"
                            type="button"
                            onClick={() => void onArchive(employee)}
                          >
                            В архив
                          </button>
                        ) : (
                          <button
                            className="btn btn-ghost"
                            type="button"
                            onClick={() => void onRestore(employee)}
                          >
                            Восстановить
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <Modal
          title={editing ? 'Редактировать сотрудника' : 'Новый сотрудник'}
          onClose={() => setModalOpen(false)}
        >
          <p className="hint">
            Карточка сотрудника не создаёт учётную запись CRM. Изменение ставки
            в справочнике не меняет уже зафиксированные проектные ставки.
          </p>
          <form onSubmit={onSave}>
            <div className="field">
              <label>ФИО *</label>
              <input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </div>
            <div className="item-row-grid">
              <div className="field">
                <label>Категория *</label>
                <Select
                  aria-label="Категория сотрудника"
                  value={form.category}
                  onChange={(v) =>
                    setForm({
                      ...form,
                      category: v as 'STAFF' | 'FREELANCER',
                    })
                  }
                  options={[
                    { value: 'STAFF', label: 'Штатный' },
                    { value: 'FREELANCER', label: 'Фрилансер' },
                  ]}
                />
              </div>
              {canWriteRate && (
                <div className="field">
                  <label>Единица ставки *</label>
                  <input
                    value={form.rateUnit}
                    onChange={(e) =>
                      setForm({ ...form, rateUnit: e.target.value })
                    }
                    required
                  />
                </div>
              )}
            </div>
            <div className="field">
              <label>Специализации * (через запятую)</label>
              <input
                value={form.specializationsText}
                onChange={(e) =>
                  setForm({ ...form, specializationsText: e.target.value })
                }
                list="spec-suggestions"
                required
              />
              <datalist id="spec-suggestions">
                {suggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            {canWriteRate && (
              <div className="field">
                <label>Базовая ставка (₸) *</label>
                <input
                  type="number"
                  min={0}
                  value={form.baseRate}
                  onChange={(e) =>
                    setForm({ ...form, baseRate: e.target.value })
                  }
                  required
                />
              </div>
            )}
            <div className="field">
              <label>Должность / роль</label>
              <input
                value={form.position}
                onChange={(e) => setForm({ ...form, position: e.target.value })}
                placeholder="Например, SMM-специалист"
              />
            </div>
            <div className="item-row-grid">
              <div className="field">
                <label>Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Телефон</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label>Заметки</label>
              <textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Ответственный менеджер</label>
              <Select
                aria-label="Ответственный менеджер"
                value={form.managerUserId}
                placeholder="Не назначен"
                onChange={(v) => setForm({ ...form, managerUserId: v })}
                options={[
                  { value: '', label: 'Не назначен' },
                  ...assignees.map((u) => ({
                    value: u.id,
                    label: `${u.fullName} · ${roleNames(u.roles)}`,
                  })),
                ]}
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
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
