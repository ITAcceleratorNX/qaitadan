import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { formatMoney } from '../../api/client';
import {
  archivePackage,
  createPackage,
  getPackage,
  getPackageEstimatedTotal,
  listEmployees,
  listPackages,
  listServices,
  removePackageItem,
  restorePackage,
  updatePackage,
  type Employee,
  type Package,
  type PackageItem,
  type Service,
  type StatusFilter,
} from '../../api/directories';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { Select } from '../../components/Select';
import { KanbanBoard, type KanbanColumnId } from '../../components/KanbanBoard';
import { MemberStack } from '../../components/MemberBadge';
import { CardDates, todayIso } from '../../components/CardDates';

type DraftItem = {
  id?: string;
  source: 'CATALOG' | 'MANUAL';
  serviceId: string;
  name: string;
  workScope: string;
  quantity: string;
  unitPrice: string;
};

const emptyItem = (): DraftItem => ({
  source: 'MANUAL',
  serviceId: '',
  name: '',
  workScope: '',
  quantity: '1',
  unitPrice: '',
});

export function PackagesTab() {
  const { can } = useAuth();
  const canManageDirectories = can('catalog.write');
  const [items, setItems] = useState<Package[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [responsibleEmployeeId, setResponsibleEmployeeId] = useState('');
  const [validFrom, setValidFrom] = useState(todayIso());
  const [validTo, setValidTo] = useState('');
  const [draftItems, setDraftItems] = useState<DraftItem[]>([emptyItem()]);
  const [serverEstimate, setServerEstimate] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const estimated = useMemo(() => {
    return draftItems.reduce((sum, item) => {
      const qty = Number(item.quantity) || 0;
      const unit = Number(item.unitPrice) || 0;
      return sum + qty * unit;
    }, 0);
  }, [draftItems]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listPackages({ q, status });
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

  async function openCreate() {
    setEditingId(null);
    setName('');
    setDescription('');
    setPrice('');
    setResponsibleEmployeeId('');
    setValidFrom(todayIso());
    setValidTo('');
    setDraftItems([emptyItem()]);
    setServerEstimate(null);
    setFormError('');
    const svc = await listServices({ status: 'active' });
    setServices(svc.items);
    setModalOpen(true);
  }

  function mapItems(items: PackageItem[]): DraftItem[] {
    return items.map((item) => ({
      id: item.id,
      source: item.source,
      serviceId: item.serviceId ?? '',
      name: item.name,
      workScope: item.workScope ?? '',
      quantity: String(item.quantity),
      unitPrice: String(item.unitPrice),
    }));
  }

  async function openEdit(pkg: Package) {
    setFormError('');
    const [full, estimate, svc] = await Promise.all([
      getPackage(pkg.id),
      getPackageEstimatedTotal(pkg.id),
      listServices({ status: 'active' }),
    ]);
    setServices(svc.items);
    setEditingId(pkg.id);
    setName(full.name);
    setDescription(full.description ?? '');
    setPrice(full.price);
    setResponsibleEmployeeId(full.responsibleEmployeeId ?? '');
    setValidFrom(full.validFrom ?? '');
    setValidTo(full.validTo ?? '');
    setDraftItems(mapItems(full.items ?? []));
    setServerEstimate(estimate.estimatedItemsTotal);
    setModalOpen(true);
  }

  function updateItem(index: number, patch: Partial<DraftItem>) {
    setDraftItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }

  async function excludeItem(index: number) {
    const item = draftItems[index];
    if (draftItems.length <= 1) {
      setFormError('В пакете должна остаться хотя бы одна позиция');
      return;
    }
    if (editingId && item.id) {
      if (
        !confirm(`Исключить позицию «${item.name}» из сохранённого пакета?`)
      ) {
        return;
      }
      try {
        await removePackageItem(editingId, item.id);
        const [full, estimate] = await Promise.all([
          getPackage(editingId),
          getPackageEstimatedTotal(editingId),
        ]);
        setDraftItems(mapItems(full.items ?? []));
        setServerEstimate(estimate.estimatedItemsTotal);
        await load();
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : 'Не удалось исключить позицию',
        );
      }
      return;
    }
    setDraftItems((prev) => prev.filter((_, i) => i !== index));
  }

  function onPickService(index: number, serviceId: string) {
    const service = services.find((s) => s.id === serviceId);
    updateItem(index, {
      source: 'CATALOG',
      serviceId,
      name: service?.name ?? '',
      workScope: service?.workScope ?? '',
      unitPrice: service?.unitPrice ?? '',
    });
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const priceNum = Number(price);
    if (!name.trim()) return setFormError('Укажите название пакета');
    if (Number.isNaN(priceNum) || priceNum < 0) {
      return setFormError('Цена пакета не может быть отрицательной');
    }
    if (draftItems.length === 0) {
      return setFormError('Добавьте хотя бы одну позицию');
    }
    if (validFrom && validTo && validFrom > validTo) {
      return setFormError('Дата начала не может быть позже даты окончания');
    }

    const payloadItems = [];
    for (const item of draftItems) {
      const qty = Number(item.quantity);
      const unit = Number(item.unitPrice);
      if (!item.name.trim()) {
        return setFormError('У каждой позиции должно быть название');
      }
      if (Number.isNaN(qty) || qty < 0 || Number.isNaN(unit) || unit < 0) {
        return setFormError(
          'Количество и стоимость позиции не могут быть отрицательными',
        );
      }
      if (item.source === 'CATALOG' && !item.serviceId) {
        return setFormError('Выберите услугу из каталога');
      }
      payloadItems.push({
        source: item.source,
        serviceId: item.source === 'CATALOG' ? item.serviceId : undefined,
        name: item.name.trim(),
        workScope: item.workScope.trim() || undefined,
        quantity: qty,
        unitPrice: unit,
      });
    }

    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || undefined,
        price: priceNum,
        items: payloadItems,
        responsibleEmployeeId: responsibleEmployeeId || null,
        validFrom: validFrom || null,
        validTo: validTo || null,
      };
      if (editingId) await updatePackage(editingId, body);
      else await createPackage(body);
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
      if (!confirm(`Архивировать пакет «${item.name}»?`)) return;
    }
    setItems((prev) =>
      prev.map((p) =>
        p.id === itemId ? { ...p, isActive: !shouldArchive } : p,
      ),
    );
    try {
      if (shouldArchive) await archivePackage(itemId);
      else await restorePackage(itemId);
      if (status !== 'all') await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка перемещения');
      await load();
    }
  }

  async function onArchive(pkg: Package) {
    if (!confirm(`Архивировать пакет «${pkg.name}»?`)) return;
    try {
      await archivePackage(pkg.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка архивации');
    }
  }

  async function onRestore(pkg: Package) {
    try {
      await restorePackage(pkg.id);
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
            placeholder="Поиск по пакетам"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Select
            aria-label="Статус пакетов"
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
          <button
            className="btn"
            type="button"
            onClick={() => void openCreate()}
          >
            + Пакет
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
          renderCard={(pkg) => (
            <article className={`lead-card ${pkg.isActive ? '' : 'archived'}`}>
              <h4 className="lead-card-title">{pkg.name}</h4>
              <div className="lead-card-meta">
                <div className="lead-card-row">
                  <span>Цена пакета</span>
                  <strong>{formatMoney(pkg.price)}</strong>
                </div>
                <div className="lead-card-row">
                  <span>Позиции</span>
                  <strong>{pkg.itemsCount}</strong>
                </div>
                <div className="lead-card-row">
                  <span>Ориентир</span>
                  <strong>{formatMoney(pkg.estimatedItemsTotal)}</strong>
                </div>
              </div>
              <CardDates validFrom={pkg.validFrom} validTo={pkg.validTo} />
              <div className="lead-card-members">
                <MemberStack
                  members={
                    pkg.responsibleEmployee ? [pkg.responsibleEmployee] : []
                  }
                />
              </div>
              {canManageDirectories && (
                <div className="lead-card-actions">
                  <button
                    className="btn btn-ghost"
                    type="button"
                    onClick={() => void openEdit(pkg)}
                  >
                    Изменить
                  </button>
                  {pkg.isActive ? (
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => void onArchive(pkg)}
                    >
                      В архив
                    </button>
                  ) : (
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => void onRestore(pkg)}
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
          title={editingId ? 'Редактировать пакет' : 'Новый пакет'}
          onClose={() => setModalOpen(false)}
        >
          <p className="hint">
            Изменение справочника не меняет стоимость уже созданных проектов.
          </p>
          <form onSubmit={onSave}>
            <div className="field">
              <label>Название *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Описание</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="item-row-grid">
              <div className="field">
                <label>Цена пакета (₸) *</label>
                <input
                  type="number"
                  min={0}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Ориентировочная сумма позиций</label>
                <input value={formatMoney(estimated)} readOnly />
                {serverEstimate !== null && (
                  <p className="hint" style={{ marginTop: '0.35rem' }}>
                    С сервера: {formatMoney(serverEstimate)}
                  </p>
                )}
              </div>
            </div>
            <div className="item-row-grid">
              <div className="field">
                <label>Действует с</label>
                <input
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Действует по</label>
                <input
                  type="date"
                  value={validTo}
                  onChange={(e) => setValidTo(e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label>Ответственный сотрудник</label>
              <Select
                aria-label="Ответственный сотрудник"
                value={responsibleEmployeeId}
                placeholder="Не назначен"
                onChange={setResponsibleEmployeeId}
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

            <h3>Состав пакета</h3>
            {draftItems.map((item, index) => (
              <div className="item-row" key={index}>
                <div className="item-row-grid">
                  <div className="field">
                    <label>Источник</label>
                    <Select
                      aria-label="Источник позиции"
                      value={item.source}
                      onChange={(v) =>
                        updateItem(index, {
                          source: v as 'CATALOG' | 'MANUAL',
                          serviceId: '',
                        })
                      }
                      options={[
                        { value: 'CATALOG', label: 'Из каталога' },
                        { value: 'MANUAL', label: 'Вручную' },
                      ]}
                    />
                  </div>
                  {item.source === 'CATALOG' ? (
                    <div className="field">
                      <label>Услуга</label>
                      <Select
                        aria-label="Услуга из каталога"
                        value={item.serviceId}
                        placeholder="Выберите…"
                        onChange={(v) => onPickService(index, v)}
                        options={services.map((s) => ({
                          value: s.id,
                          label: s.name,
                        }))}
                      />
                    </div>
                  ) : (
                    <div className="field">
                      <label>Название позиции *</label>
                      <input
                        value={item.name}
                        onChange={(e) =>
                          updateItem(index, { name: e.target.value })
                        }
                      />
                    </div>
                  )}
                </div>
                {item.source === 'CATALOG' && (
                  <div className="field">
                    <label>Название в пакете *</label>
                    <input
                      value={item.name}
                      onChange={(e) =>
                        updateItem(index, { name: e.target.value })
                      }
                    />
                  </div>
                )}
                <div className="item-row-grid">
                  <div className="field">
                    <label>Объём работ</label>
                    <input
                      value={item.workScope}
                      onChange={(e) =>
                        updateItem(index, { workScope: e.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>Количество</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(index, { quantity: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="item-row-grid">
                  <div className="field">
                    <label>Справочная стоимость (₸)</label>
                    <input
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(e) =>
                        updateItem(index, { unitPrice: e.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>&nbsp;</label>
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={() => void excludeItem(index)}
                      disabled={draftItems.length === 1}
                    >
                      Исключить
                    </button>
                  </div>
                </div>
              </div>
            ))}

            <div className="toolbar-left" style={{ marginBottom: '1rem' }}>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() =>
                  setDraftItems((prev) => [
                    ...prev,
                    { ...emptyItem(), source: 'CATALOG' },
                  ])
                }
              >
                Из каталога
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setDraftItems((prev) => [...prev, emptyItem()])}
              >
                Вручную
              </button>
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
