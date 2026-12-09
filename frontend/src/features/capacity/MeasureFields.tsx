import { useFormContext, useWatch } from 'react-hook-form';
import { FieldRow, SelectField, TextField } from '../../shared/ui/form';
import { selectable, useReferences } from '../references/ReferencesContext';
import type { NormForm } from './schema';

/**
 * Что нормируется: контекст, показатель, единица работ и период. Общие поля
 * базового и личного норматива.
 */
export function MeasureFields() {
  const { control } = useFormContext<NormForm>();
  const { workUnits, options } = useReferences();
  const metric = useWatch({ control, name: 'metric' });
  return (
    <>
      <FieldRow>
        <SelectField
          control={control}
          name="context"
          label="Контекст"
          required
          options={options('capacityContext')}
        />
        <SelectField
          control={control}
          name="metric"
          label="Показатель"
          required
          options={options('capacityMetric')}
        />
      </FieldRow>
      {metric !== 'MAX_ACTIVE_PROJECTS' && (
        <SelectField
          control={control}
          name="workUnitId"
          label="Единица работ"
          required={metric === 'UNITS_PER_MONTH'}
          options={selectable(workUnits, undefined, 'Не указана')}
        />
      )}
      {metric !== 'UNITS_PER_MONTH' && (
        <FieldRow>
          <TextField
            control={control}
            name="periodCount"
            label="Период, число"
            inputMode="numeric"
            placeholder="Без периода"
          />
          <SelectField
            control={control}
            name="periodUnit"
            label="Период, единица"
            options={[
              { value: '', label: 'Без периода' },
              ...options('capacityPeriodUnit'),
            ]}
          />
        </FieldRow>
      )}
    </>
  );
}
