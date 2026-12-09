import { useFormContext, useWatch } from 'react-hook-form';
import type { ServiceResponse } from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import {
  DecimalField,
  FieldRow,
  SelectField,
  TextField,
} from '../../shared/ui/form';
import { useReferences } from '../references/ReferencesContext';
import { VolumeFields } from './CatalogFields';
import { serviceFitsPackage } from './rules';
import { fromService, type PackageForm } from './schema';

/** Позиция пакета: из каталога (поля заполняет услуга) или вручную. */
export function PackageItemFields({
  index,
  services,
  canRemove,
  onRemove,
}: {
  index: number;
  services: ServiceResponse[];
  canRemove: boolean;
  onRemove: () => void;
}) {
  const { options } = useReferences();
  const { control, setValue, formState } = useFormContext<PackageForm>();
  const item = useWatch({ control, name: `items.${index}` });
  const directionId = useWatch({ control, name: 'directionId' });
  const chosen = services.find(({ id }) => id === item.serviceId);
  // Новую услугу выбирают из действующих и подходящих направлению пакета
  const serviceOptions = [
    { value: '', label: 'Выберите услугу' },
    ...services
      .filter(
        (service) =>
          service.id === item.serviceId ||
          (service.isActive && serviceFitsPackage(service, directionId)),
      )
      .map((service) => ({
        value: service.id,
        label: service.isActive ? service.name : `${service.name} (архив)`,
      })),
  ];

  const fillFrom = (serviceId: string) => {
    const service = services.find(({ id }) => id === serviceId);
    if (!service) return;
    const values = fromService(service);
    // После первой попытки сохранить ошибки обновляются сразу
    const options = { shouldValidate: formState.isSubmitted };
    setValue(`items.${index}.name`, values.name, options);
    setValue(`items.${index}.workScope`, values.workScope, options);
    setValue(`items.${index}.unitPrice`, values.unitPrice, options);
    setValue(`items.${index}.volume`, values.volume, options);
    setValue(`items.${index}.workUnitId`, values.workUnitId, options);
  };

  return (
    <div className="item-row">
      <FieldRow>
        <SelectField
          control={control}
          name={`items.${index}.source`}
          label="Источник"
          options={options('packageItemSource')}
          onSelect={() => {
            setValue(`items.${index}.serviceId`, '');
          }}
        />
        {item.source === 'CATALOG' && (
          <SelectField
            control={control}
            name={`items.${index}.serviceId`}
            label="Услуга"
            required
            options={serviceOptions}
            onSelect={fillFrom}
          />
        )}
      </FieldRow>
      {item.source === 'CATALOG' && chosen && !chosen.isActive && (
        <p className="hint">
          Услуга в архиве: пакет недоступен для выбора в новых сделках, пока её
          не заменят.
        </p>
      )}
      {item.source === 'CATALOG' &&
        chosen &&
        !serviceFitsPackage(chosen, directionId) && (
          <p className="field-error">
            Услуга другого направления: выберите общую услугу или услугу
            направления пакета.
          </p>
        )}
      <TextField
        control={control}
        name={`items.${index}.name`}
        label="Название в пакете"
        required
      />
      <FieldRow>
        <DecimalField
          control={control}
          name={`items.${index}.unitPrice`}
          label="Цена за единицу, ₸"
          required
        />
        <DecimalField
          control={control}
          name={`items.${index}.quantity`}
          label="Количество"
          required
        />
      </FieldRow>
      <VolumeFields
        control={control}
        volume={`items.${index}.volume`}
        workUnitId={`items.${index}.workUnitId`}
        savedWorkUnitId={item.saved.workUnitId || undefined}
      />
      <TextField
        control={control}
        name={`items.${index}.workScope`}
        label="Состав работ"
      />
      <Button variant="secondary" onClick={onRemove} disabled={!canRemove}>
        Убрать позицию
      </Button>
    </div>
  );
}
