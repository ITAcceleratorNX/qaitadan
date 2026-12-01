import { useState } from 'react';
import { servicesApi, type Service } from '../../api/catalog';
import {
  DecimalField,
  FieldRow,
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
} from '../../components/fields';
import { Modal } from '../../components/Modal';
import { useSubmit } from '../../hooks/useSubmit';
import { useReferences } from '../../references/ReferencesContext';
import {
  CatalogFields,
  VolumeFields,
  toCatalogBody,
  toCatalogForm,
} from './CatalogFields';

type ServiceModalProps = {
  item: Service | null;
  onClose: () => void;
  onSaved: () => void;
};

export function ServiceModal({ item, onClose, onSaved }: ServiceModalProps) {
  const { directionId, options } = useReferences();
  const [form, setForm] = useState({
    ...toCatalogForm(item, directionId),
    type: item?.type ?? 'MONTHLY',
    unitPrice: item?.unitPrice ?? '',
    billingUnit: item?.billingUnit ?? 'месяц',
    workScope: item?.workScope ?? '',
    volume: item?.baseVolume ?? '',
    workUnitId: item?.workUnit?.id ?? '',
  });
  const change = (patch: Partial<typeof form>) =>
    setForm((current) => ({ ...current, ...patch }));

  const { error, saving, onSubmit } = useSubmit(async () => {
    const body = {
      ...toCatalogBody(form),
      type: form.type,
      unitPrice: form.unitPrice,
      billingUnit: form.billingUnit,
      workScope: form.workScope || null,
      workUnitId: form.workUnitId || null,
      baseVolume: form.volume || null,
    };
    if (item) {
      await servicesApi.update(item.id, { ...body, version: item.version });
    } else {
      await servicesApi.create(body);
    }
    onSaved();
  });

  return (
    <Modal title={item ? 'Изменить услугу' : 'Новая услуга'} onClose={onClose}>
      <p className="hint">
        Цена справочная: уже созданные проекты и пакеты не изменятся.
      </p>
      <form onSubmit={onSubmit}>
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
            label="Базовая стоимость, ₸"
            required
            value={form.unitPrice}
            onChange={(unitPrice) => change({ unitPrice })}
          />
          <TextField
            label="За что цена"
            required
            maxLength={50}
            placeholder="Например, месяц"
            value={form.billingUnit}
            onChange={(billingUnit) => change({ billingUnit })}
          />
        </FieldRow>
        <SelectField
          label="Тип"
          required
          value={form.type}
          options={options('serviceType')}
          onChange={(type) => change({ type })}
        />
        <VolumeFields
          volume={form.volume}
          workUnitId={form.workUnitId}
          currentWorkUnitId={item?.workUnit?.id}
          onChange={change}
        />
        <TextAreaField
          label="Состав работ"
          maxLength={500}
          value={form.workScope}
          onChange={(workScope) => change({ workScope })}
        />
        <CatalogFields item={item} form={form} onChange={change} />
        <FormActions error={error} saving={saving} onCancel={onClose} />
      </form>
    </Modal>
  );
}
