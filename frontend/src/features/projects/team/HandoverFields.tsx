import { useFieldArray, useFormContext } from 'react-hook-form';
import { formatQuantity } from '../../../shared/lib/format';
import { DecimalField } from '../../../shared/ui/form';
import type { ReplaceForm } from '../schema';
import type { VolumeRow } from '../volumes';

/**
 * Сколько плана получает новый исполнитель. Предложен весь остаток: принятое и незакрытые
 * задачи остаются у прежнего (ТЗ Production 3.1 §4).
 */
export function HandoverFields({ volumes }: { volumes: VolumeRow[] }) {
  const { control } = useFormContext<ReplaceForm>();
  const { fields } = useFieldArray({ control, name: 'handover' });
  if (fields.length === 0) return null;
  const inWork = volumes.some(({ reserved }) => reserved !== '0');
  return (
    <fieldset className="field">
      <legend className="field-label">Передать остаток плана</legend>
      {fields.map((field, index) => {
        const row = volumes.find((v) => v.scopeItemId === field.scopeItemId);
        return (
          <div key={field.id}>
            <DecimalField
              control={control}
              name={`handover.${index}.plannedVolume`}
              label={field.name}
            />
            {row && (
              <div className="muted-line">
                План {formatQuantity(row.allocated ?? '0')}, принято{' '}
                {formatQuantity(row.accepted)}, в работе{' '}
                {formatQuantity(row.reserved)} — свободно{' '}
                {formatQuantity(row.available)}
              </div>
            )}
          </div>
        );
      })}
      <p className="hint">
        Принятая работа остаётся за прежним исполнителем. Пустое поле — остаток
        не передаётся.
        {inWork &&
          ' Незакрытые задачи исполнителя сами не меняют: переназначьте их в «Задачах».'}
      </p>
    </fieldset>
  );
}
