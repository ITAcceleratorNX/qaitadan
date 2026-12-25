import { useFormContext, useWatch } from 'react-hook-form';
import {
  DateField,
  FieldRow,
  MoneyField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { selectable, useReferences } from '../references/ReferencesContext';
import { SCHEME_FIELDS, type RateVersionForm } from './schema';
import { PayRulesFields } from './PayRulesFields';
import { TierBasisField } from './TierBasisField';
import { TierFields } from './TierFields';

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
      <PayRulesFields />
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
          <TierBasisField />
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
