import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { Button } from '../../shared/ui/Button';
import {
  CheckboxField,
  FieldRow,
  MoneyField,
  TextField,
} from '../../shared/ui/form';
import { emptyTier, type TierForm } from './tiers';

type TiersForm = { tiers: TierForm[] };

/**
 * Сдельная оплата: интервалы объёма с явной включённостью границ. Общие для
 * базовой ставки и личных условий оплаты: форме нужно поле tiers.
 */
export function TierFields({
  legend = 'Тарифные интервалы',
}: {
  legend?: string;
}) {
  const { control, formState } = useFormContext<TiersForm>();
  const tiers = useFieldArray({ control, name: 'tiers' });
  const watched = useWatch({ control, name: 'tiers' });
  const rootError =
    formState.errors.tiers?.root?.message ?? formState.errors.tiers?.message;
  return (
    <fieldset className="check-group">
      <legend>{legend}</legend>
      <p className="muted-line">
        Например, длительность ролика: «от 0 включительно до 45 не
        включительно». Интервалы не должны пересекаться; без «до» — без верхней
        границы.
      </p>
      {rootError && <div className="field-error">{rootError}</div>}
      {tiers.fields.map((field, index) => (
        <div className="item-row" key={field.id}>
          <FieldRow>
            <TextField
              control={control}
              name={`tiers.${index}.fromVolume`}
              label="От"
              inputMode="decimal"
              required
            />
            <TextField
              control={control}
              name={`tiers.${index}.toVolume`}
              label="До"
              inputMode="decimal"
              placeholder="Без границы"
            />
          </FieldRow>
          <FieldRow>
            <CheckboxField
              control={control}
              name={`tiers.${index}.fromInclusive`}
              label="«От» включительно"
            />
            <CheckboxField
              control={control}
              name={`tiers.${index}.toInclusive`}
              label="«До» включительно"
            />
          </FieldRow>
          <MoneyField
            control={control}
            name={`tiers.${index}.rate`}
            label="Ставка за единицу"
            required
          />
          <Button
            variant="secondary"
            disabled={tiers.fields.length === 1}
            onClick={() => {
              tiers.remove(index);
            }}
          >
            Убрать интервал
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        icon="plus"
        onClick={() => {
          // Следующий интервал начинается там, где закончился предыдущий
          tiers.append(emptyTier(watched.at(-1)?.toVolume ?? ''));
        }}
      >
        Добавить интервал
      </Button>
    </fieldset>
  );
}
