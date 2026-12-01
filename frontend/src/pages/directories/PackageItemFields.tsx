import type { PackageItem, Service } from '../../api/catalog';
import {
  DecimalField,
  FieldRow,
  SelectField,
  TextField,
} from '../../components/fields';
import { selectable, useReferences } from '../../references/ReferencesContext';
import { VolumeFields } from './CatalogFields';

/** Позиция в форме; key нужен React, чтобы не перепутать строки после удаления. */
export type ItemForm = {
  key: string;
  source: string;
  serviceId: string;
  name: string;
  workScope: string;
  quantity: string;
  unitPrice: string;
  volume: string;
  workUnitId: string;
  /** Сохранённые значения: их можно оставить, даже если запись ушла в архив */
  saved: { serviceId?: string; workUnitId?: string };
};

export const emptyItem = (source: string): ItemForm => ({
  key: crypto.randomUUID(),
  source,
  serviceId: '',
  name: '',
  workScope: '',
  quantity: '1',
  unitPrice: '',
  volume: '',
  workUnitId: '',
  saved: {},
});

export const toItemForm = (item: PackageItem): ItemForm => ({
  key: crypto.randomUUID(),
  source: item.source,
  serviceId: item.serviceId ?? '',
  name: item.name,
  workScope: item.workScope ?? '',
  quantity: item.quantity,
  unitPrice: item.unitPrice,
  volume: item.volume ?? '',
  workUnitId: item.workUnit?.id ?? '',
  saved: {
    serviceId: item.serviceId ?? undefined,
    workUnitId: item.workUnit?.id,
  },
});

export const toItemBody = (item: ItemForm) => ({
  source: item.source,
  serviceId: item.source === 'CATALOG' ? item.serviceId || null : null,
  name: item.name,
  workScope: item.workScope || null,
  quantity: item.quantity,
  unitPrice: item.unitPrice,
  workUnitId: item.workUnitId || null,
  volume: item.volume || null,
});

/** Услуга заполняет позицию своими значениями, дальше их можно изменить. */
const fromService = (service: Service): Partial<ItemForm> => ({
  serviceId: service.id,
  name: service.name,
  workScope: service.workScope ?? '',
  unitPrice: service.unitPrice,
  volume: service.baseVolume ?? '',
  workUnitId: service.workUnit?.id ?? '',
});

type PackageItemFieldsProps = {
  item: ItemForm;
  services: Service[];
  canRemove: boolean;
  onChange: (patch: Partial<ItemForm>) => void;
  onRemove: () => void;
};

export function PackageItemFields({
  item,
  services,
  canRemove,
  onChange,
  onRemove,
}: PackageItemFieldsProps) {
  const { options } = useReferences();

  return (
    <div className="item-row">
      <FieldRow>
        <SelectField
          label="Источник"
          value={item.source}
          options={options('packageItemSource')}
          onChange={(source) => onChange({ source, serviceId: '' })}
        />
        {item.source === 'CATALOG' && (
          <SelectField
            label="Услуга"
            required
            value={item.serviceId}
            options={selectable(
              services,
              item.saved.serviceId,
              'Выберите услугу',
            )}
            onChange={(id) => {
              const service = services.find((other) => other.id === id);
              onChange(service ? fromService(service) : { serviceId: '' });
            }}
          />
        )}
      </FieldRow>
      <TextField
        label="Название в пакете"
        required
        maxLength={200}
        value={item.name}
        onChange={(name) => onChange({ name })}
      />
      <FieldRow>
        <DecimalField
          label="Цена за единицу, ₸"
          required
          value={item.unitPrice}
          onChange={(unitPrice) => onChange({ unitPrice })}
        />
        <DecimalField
          label="Количество"
          required
          value={item.quantity}
          onChange={(quantity) => onChange({ quantity })}
        />
      </FieldRow>
      <VolumeFields
        volume={item.volume}
        workUnitId={item.workUnitId}
        currentWorkUnitId={item.saved.workUnitId}
        onChange={onChange}
      />
      <TextField
        label="Состав работ"
        maxLength={500}
        value={item.workScope}
        onChange={(workScope) => onChange({ workScope })}
      />
      <button
        className="btn btn-secondary"
        type="button"
        onClick={onRemove}
        disabled={!canRemove}
      >
        Убрать позицию
      </button>
    </div>
  );
}
