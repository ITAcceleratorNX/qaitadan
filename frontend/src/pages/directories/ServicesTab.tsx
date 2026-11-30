import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { formatMoney } from '../../api/client';
import {
  archiveService,
  createService,
  listEmployees,
  listServices,
  restoreService,
  updateService,
  type Employee,
  type Service,
  type StatusFilter,
} from '../../api/directories';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { Select } from '../../components/Select';
import { KanbanBoard, type KanbanColumnId } from '../../components/KanbanBoard';
import { MemberStack } from '../../components/MemberBadge';
import { CardDates, todayIso } from '../../components/CardDates';

const emptyForm = {
  name: '',
  description: '',
  type: 'MONTHLY' as 'MONTHLY' | 'ONE_TIME',
  unitPrice: '',
  billingUnit: 'месяц',
  workScope: '',
  responsibleEmployeeId: '',
  validFrom: todayIso(),
  validTo: '',
};

export function ServicesTab() {
  const { can } = useAuth();
  const canManageDirectories = can('catalog.write');
  const [items, setItems] = useState<Service[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listServices({ q, status });
      setItems(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, [q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void listEmployees({ status: 'active' })
      .then((data) => setEmployees(data.items))
      .catch(() => setEmployees([]));
  }, []);

  const columns = useMemo(() => {
    const active = {
      id: 'active' as const,
      title: 'Активные',
      tone: 'active' as const,
      items: items.filter((i) => i.isActive),
    };
    const archived = {
      id: 'archived' as const,
      title: 'Архив',
      tone: 'archived' as const,
      items: items.filter((i) => !i.isActive),
    };
    if (status === 'active') return [active];
    if (status === 'archived') return [archived];
    return [active, archived];
  }, [items, status]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(service: Service) {
    setEditing(service);
    setForm({
      name: service.name,
      description: service.description ?? '',
      type: service.type,
      unitPrice: service.unitPrice,
      billingUnit: service.billingUnit,
      workScope: service.workScope ?? '',
      responsibleEmployeeId: service.responsibleEmployeeId ?? '',
      validFrom: service.validFrom ?? '',
      validTo: service.validTo ?? '',
    });
    setFormError('');
    setModalOpen(true);
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const price = Number(form.unitPrice);
    if (!form.name.trim()) return setFormError('Укажите название');
    if (!form.billingUnit.trim())
      return setFormError('Укажите единицу расчёта');
    if (Number.isNaN(price) || price < 0) {
      return setFormError('Стоимость не может быть отрицательной');
    }
    if (form.validFrom && form.validTo && form.validFrom > form.validTo) {
      return setFormError('Дата начала не может быть позже даты окончания');
    }

    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        type: form.type,
        unitPrice: price,
        billingUnit: form.billingUnit.trim(),
        workScope: form.workScope.trim() || undefined,
        responsibleEmployeeId: form.responsibleEmployeeId || null,
        validFrom: form.validFrom || null,
        validTo: form.validTo || null,
      };
      if (editing) await updateService(editing.id, body);
      else await createService(body);
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  }

  async function onMove(itemId: string, to: KanbanColumnId) {
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    const shouldArchive = to === 'archived';
    if (item.isActive === !shouldArchive) return;
    if (shouldArchive) {
      if (!confirm(`Архивировать услугу «${item.name}»?`)) return;
    }
    setItems((prev) =>
      prev.map((s) =>
        s.id === itemId ? { ...s, isActive: !shouldArchive } : s,
      ),
    );
    try {
      if (shouldArchive) await archiveService(itemId);
      else await restoreService(itemId);
      if (status !== 'all') await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка перемещения');
      await load();
    }
  }

  async function onArchive(service: Service) {
    if (!confirm(`Архивировать услугу «${service.name}»?`)) return;
    try {
      await archiveService(service.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка архивации');
    }
  }

  async function onRestore(service: Service) {
    try {
      await restoreService(service.id);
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
            placeholder="Поиск по услугам"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Select
            aria-label="Статус услуг"
            value={status}
            onChange={(v) => setStatus(v as StatusFilter)}
            options={[
              { value: 'active', label: 'Активные' },
              { value: 'archived', label: 'Архив' },
              { value: 'all', label: 'Все' },
            ]}
          />
        </div>
        {canManageDirectories && (
          <button className="btn" type="button" onClick={openCreate}>
            + Услуга
          </button>
        )}
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <div className="state">Загрузка доски…</div>
      ) : (
        <KanbanBoard
          columns={columns}
          canDrag={canManageDirectories}
          onMove={onMove}
          renderCard={(service) => (
            <article
              className={`lead-card ${service.isActive ? '' : 'archived'}`}
            >
              <h4 className="lead-card-title">{service.name}</h4>
              <div className="lead-card-meta">
                <div className="lead-card-row">
                  <span>Тип</span>
                  <strong>
                    {service.type === 'MONTHLY' ? 'Ежемесячная' : 'Разовая'}
                  </strong>
                </div>
                <div className="lead-card-row">
                  <span>Стоимость</span>
                  <strong>{formatMoney(service.unitPrice)}</strong>
                </div>
                <div className="lead-card-row">
                  <span>Единица</span>
                  <strong>{service.billingUnit}</strong>
                </div>
                {service.workScope && <div>{service.workScope}</div>}
              </div>
              <CardDates
                validFrom={service.validFrom}
                validTo={service.validTo}
              />
              <div className="lead-card-members">
                <MemberStack
                  members={
                    service.responsibleEmployee
                      ? [service.responsibleEmployee]
                      : []
                  }
                />
              </div>
              {canManageDirectories && (
                <div className="lead-card-actions">
                  <button
                    className="btn btn-ghost"
                    type="button"
                    onClick={() => openEdit(service)}
                  >
                    Изменить
                  </button>
                  {service.isActive ? (
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => void onArchive(service)}
                    >
                      В архив
                    </button>
                  ) : (
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => void onRestore(service)}
                    >
                      Восстановить
                    </button>
                  )}
                </div>
              )}
            </article>
          )}
        />
      )}

      {modalOpen && (
        <Modal
          title={editing ? 'Редактировать услугу' : 'Новая услуга'}
          onClose={() => setModalOpen(false)}
        >
          <p className="hint">
            Изменение справочника не меняет стоимость уже созданных проектов.
          </p>
          <form onSubmit={onSave}>
            <div className="field">
              <label>Название *</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label>Описание</label>
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </div>
            <div className="item-row-grid">
              <div className="field">
                <label>Тип *</label>
                <Select
                  aria-label="Тип услуги"
                  value={form.type}
                  onChange={(v) =>
                    setForm({
                      ...form,
                      type: v as 'MONTHLY' | 'ONE_TIME',
                    })
                  }
                  options={[
                    { value: 'MONTHLY', label: 'Ежемесячная' },
                    { value: 'ONE_TIME', label: 'Разовая' },
                  ]}
                />
              </div>
              <div className="field">
                <label>Базовая стоимость (₸) *</label>
                <input
                  type="number"
                  min={0}
                  value={form.unitPrice}
                  onChange={(e) =>
                    setForm({ ...form, unitPrice: e.target.value })
                  }
                  required
                />
              </div>
            </div>
            <div className="field">
              <label>Единица расчёта *</label>
              <input
                value={form.billingUnit}
                onChange={(e) =>
                  setForm({ ...form, billingUnit: e.target.value })
                }
                required
              />
            </div>
            <div className="item-row-grid">
              <div className="field">
                <label>Действует с</label>
                <input
                  type="date"
                  value={form.validFrom}
                  onChange={(e) =>
                    setForm({ ...form, validFrom: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label>Действует по</label>
                <input
                  type="date"
                  value={form.validTo}
                  onChange={(e) =>
                    setForm({ ...form, validTo: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="field">
              <label>Ответственный сотрудник</label>
              <Select
                aria-label="Ответственный сотрудник"
                value={form.responsibleEmployeeId}
                placeholder="Не назначен"
                onChange={(v) => setForm({ ...form, responsibleEmployeeId: v })}
                options={[
                  { value: '', label: 'Не назначен' },
                  ...employees.map((e) => {
                    const role =
                      e.position ||
                      (e.category === 'STAFF' ? 'Штатный' : 'Фрилансер');
                    return {
                      value: e.id,
                      label: `${e.fullName} · ${role}`,
                    };
                  }),
                ]}
              />
            </div>
            <div className="field">
              <label>Объём работ</label>
              <textarea
                value={form.workScope}
                onChange={(e) =>
                  setForm({ ...form, workScope: e.target.value })
                }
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
