import { useFieldArray, useWatch, type UseFormReturn } from 'react-hook-form';
import type { CalculationRoleResponse } from '../../../shared/api/schema';
import { Button } from '../../../shared/ui/Button';
import {
  CheckboxField,
  DecimalField,
  SelectField,
  TextField,
} from '../../../shared/ui/form';
import { EMPTY_RESOURCE, type CalculationForm } from './schema';

const SCHEME: Record<string, string> = {
  FIXED: 'оклад',
  PER_PROJECT: 'за проект',
  FIXED_PLUS_PER_PROJECT: 'оклад + за проект',
  PER_UNIT: 'сдельно',
  MANUAL: 'вручную',
};
const RATE: Record<string, string> = {
  MISSING: 'нет ставки',
  AMBIGUOUS: 'несколько ставок',
};

/**
 * Плановая команда: расчётная потребность, а не назначение сотрудника. Значения ставок
 * здесь не показываются — только схема оплаты роли.
 */
export function ResourceRows({
  form,
  roles,
}: {
  form: UseFormReturn<CalculationForm>;
  roles: readonly CalculationRoleResponse[];
}) {
  const { control } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'resources',
  });
  const values = useWatch({ control, name: 'resources' });
  const options = roles.map((role) => ({
    value: role.id,
    label: `${role.name} — ${
      RATE[role.rateStatus] ?? SCHEME[role.scheme ?? ''] ?? ''
    }`,
  }));
  return (
    <fieldset className="calc-resources">
      <legend>Плановая команда</legend>
      {fields.map((field, index) => {
        const scheme = roles.find(
          (r) => r.id === values[index]?.projectRoleId,
        )?.scheme;
        return (
          <div className="calc-resource" key={field.id}>
            <SelectField
              control={control}
              name={`resources.${index}.projectRoleId`}
              label="Роль"
              required
              options={options}
            />
            <TextField
              control={control}
              name={`resources.${index}.quantity`}
              label="Кол-во"
              inputMode="numeric"
            />
            {scheme === 'PER_UNIT' && (
              <DecimalField
                control={control}
                name={`resources.${index}.units`}
                label="Объём, ед."
                required
              />
            )}
            {scheme === 'MANUAL' && (
              <DecimalField
                control={control}
                name={`resources.${index}.manualAmount`}
                label="Сумма, ₸"
                required
              />
            )}
            <CheckboxField
              control={control}
              name={`resources.${index}.participates`}
              label="Участвует"
            />
            <Button
              variant="secondary"
              aria-label={`Убрать строку ${String(index + 1)}`}
              onClick={() => {
                remove(index);
              }}
            >
              Убрать
            </Button>
          </div>
        );
      })}
      <Button
        variant="secondary"
        onClick={() => {
          append(EMPTY_RESOURCE);
        }}
      >
        Добавить ресурс
      </Button>
    </fieldset>
  );
}
