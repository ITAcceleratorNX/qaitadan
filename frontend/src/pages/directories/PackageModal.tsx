import { useEffect, useState } from 'react';
import { errorMessage } from '../../api/client';
import {
  packagesApi,
  servicesApi,
  type Package,
  type PackageSummary,
  type Service,
} from '../../api/catalog';
import { fetchAll } from '../../api/page';
import {
  DecimalField,
  FieldRow,
  FormActions,
  TextAreaField,
  TextField,
} from '../../components/fields';
import { Modal } from '../../components/Modal';
import { formatMoney } from '../../format';
import { useSubmit } from '../../hooks/useSubmit';
import { useReferences } from '../../references/ReferencesContext';
import { CatalogFields, toCatalogBody, toCatalogForm } from './CatalogFields';
import {
  PackageItemFields,
  emptyItem,
  toItemBody,
  toItemForm,
} from './PackageItemFields';

type PackageModalProps = {
  item: PackageSummary | null;
  onClose: () => void;
  onSaved: () => void;
};

/** Загружает состав пакета и услуги для выбора, потом показывает форму. */
export function PackageModal({ item, onClose, onSaved }: PackageModalProps) {
  const [data, setData] = useState<{
    pkg: Package | null;
    services: Service[];
  } | null>(null);
  const [error, setError] = useState('');
  const id = item?.id;

  useEffect(() => {
    Promise.all([
      id ? packagesApi.get(id) : null,
      fetchAll((page) => servicesApi.list({ status: 'all', ...page })),
    ])
      .then(([pkg, services]) => setData({ pkg, services }))
      .catch((err) => setError(errorMessage(err, 'Пакет не загрузился')));
  }, [id]);

  return (
    <Modal title={item ? 'Изменить пакет' : 'Новый пакет'} onClose={onClose}>
      {data ? (
        <PackageForm {...data} onClose={onClose} onSaved={onSaved} />
      ) : (
        <div className="state">{error || 'Загрузка…'}</div>
      )}
    </Modal>
  );
}

function PackageForm({
  pkg,
  services,
  onClose,
  onSaved,
}: {
  pkg: Package | null;
  services: Service[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { directionId } = useReferences();
  const [form, setForm] = useState({
    ...toCatalogForm(pkg, directionId),
    price: pkg?.price ?? '',
  });
  const [items, setItems] = useState(
    pkg ? pkg.items.map(toItemForm) : [emptyItem('CATALOG')],
  );
  const change = (patch: Partial<typeof form>) =>
    setForm((current) => ({ ...current, ...patch }));

  /** Для подсказки в форме; точную сумму считает backend */
  const estimated = items.reduce(
    (sum, { quantity, unitPrice }) =>
      sum + Number(quantity) * Number(unitPrice),
    0,
  );

  const { error, saving, onSubmit } = useSubmit(async () => {
    const body = {
      ...toCatalogBody(form),
      price: form.price,
      items: items.map(toItemBody),
    };
    if (pkg) {
      await packagesApi.update(pkg.id, { ...body, version: pkg.version });
    } else {
      await packagesApi.create(body);
    }
    onSaved();
  });

  return (
    <form onSubmit={onSubmit}>
      <p className="hint">
        Пакет и его состав сохраняются вместе. Уже созданные проекты не
        изменятся.
      </p>
      <TextField
        label="Название"
        required
        maxLength={200}
        value={form.name}
        onChange={(name) => change({ name })}
      />
      <TextAreaField
        label="Описание"
        maxLength={2000}
        value={form.description}
        onChange={(description) => change({ description })}
      />
      <FieldRow>
        <DecimalField
          label="Цена пакета, ₸"
          required
          value={form.price}
          onChange={(price) => change({ price })}
        />
        <TextField
          label="Сумма позиций, для справки"
          readOnly
          value={formatMoney(estimated)}
          onChange={() => undefined}
        />
      </FieldRow>
      <CatalogFields item={pkg} form={form} onChange={change} />

      <h3>Состав пакета</h3>
      {items.map((item, index) => (
        <PackageItemFields
          key={item.key}
          item={item}
          services={services}
          canRemove={items.length > 1}
          onChange={(patch) =>
            setItems((current) =>
              current.map((other, i) =>
                i === index ? { ...other, ...patch } : other,
              ),
            )
          }
          onRemove={() =>
            setItems((current) => current.filter((_, i) => i !== index))
          }
        />
      ))}
      <div className="toolbar-left">
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => setItems([...items, emptyItem('CATALOG')])}
        >
          + Из каталога
        </button>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => setItems([...items, emptyItem('MANUAL')])}
        >
          + Вручную
        </button>
      </div>
      <FormActions error={error} saving={saving} onCancel={onClose} />
    </form>
  );
}
