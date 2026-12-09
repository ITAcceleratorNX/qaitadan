import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { Button } from '../../shared/ui/Button';
import {
  CheckboxField,
  DateField,
  FieldRow,
  MoneyField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { selectable, useReferences } from '../references/ReferencesContext';
import { emptyTier, SCHEME_FIELDS, type RateVersionForm } from './schema';

/** Сдельная оплата: интервалы объёма с явной включённостью границ. */
function TierFields() {
  const { control, formState } = useFormContext<RateVersionForm>();
  const tiers = useFieldArray({ control, name: 'tiers' });
  const watched = useWatch({ control, name: 'tiers' });
  const rootError =
    formState.errors.tiers?.root?.message ?? formState.errors.tiers?.message;
  return (
    <fieldset className="check-group">
      <legend>Тарифные интервалы</legend>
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

/**
 * Поля схемы оплаты (ТЗ №3 §6.1): форма меняется по схеме. Суммы — в KZT строкой;
 * ноль сохраняется, только если его ввели явно.
 */
export function SchemeFields({
  savedWorkUnitId,
}: {
  savedWorkUnitId?: string;
}) {
  const { control } = useFormContext<RateVersionForm>();
  const { options, workUnits } = useReferences();
  const scheme = useWatch({ control, name: 'scheme' });
  const fields = SCHEME_FIELDS[scheme];
  return (
    <>
      <SelectField
        control={control}
        name="scheme"
        label="Схема оплаты"
        required
        options={options('paymentScheme')}
      />
      {scheme === 'MANUAL' && (
        <p className="hint">
          Ставка согласуется индивидуально: сумма не нужна, итог фиксируется при
          назначении на проект.
        </p>
      )}
      {(fields.salary || fields.projectRate) && (
        <FieldRow>
          {fields.salary && (
            <MoneyField
              control={control}
              name="baseSalary"
              label="Оклад в месяц"
              required
            />
          )}
          {fields.projectRate && (
            <MoneyField
              control={control}
              name="ratePerProject"
              label="Ставка за проект"
              required
            />
          )}
        </FieldRow>
      )}
      {fields.plan && (
        <TextField
          control={control}
          name="plannedProjectsPerPerson"
          label="Плановое число проектов для распределения оклада"
          inputMode="numeric"
          required
        />
      )}
      {fields.tiers && (
        <>
          <SelectField
            control={control}
            name="workUnitId"
            label="Единица работы"
            required
            options={selectable(workUnits, savedWorkUnitId, 'Выберите единицу')}
          />
          <TierFields />
        </>
      )}
      <DateField
        control={control}
        name="validFrom"
        label="Действует с"
        required
      />
      <TextAreaField
        control={control}
        name="reason"
        label="Основание изменения"
        maxLength={1000}
        required
      />
    </>
  );
}
