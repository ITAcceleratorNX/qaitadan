import { useFormContext, useWatch } from 'react-hook-form';
import type { ServiceResponse } from '../../shared/api/schema';
import {
  DecimalField,
  FieldRow,
  SelectField,
  TextField,
} from '../../shared/ui/form';
import { selectable, useReferences } from '../references/ReferencesContext';
import { VolumeFields } from './CatalogFields';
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
            options={selectable(
              services,
              item.saved.serviceId,
              'Выберите услугу',
            )}
            onSelect={fillFrom}
          />
        )}
      </FieldRow>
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
