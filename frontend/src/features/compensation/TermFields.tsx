import { useFormContext, useWatch } from 'react-hook-form';
import {
  FieldRow,
  MoneyField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { selectable, useReferences } from '../references/ReferencesContext';
import { PayRulesFields } from '../rates/PayRulesFields';
import { TierBasisField } from '../rates/TierBasisField';
import { TierFields } from '../rates/TierFields';
import { TERM_FIELDS, type Scheme, type TermValuesForm } from './schema';

const UNIT_MODES = [
  { value: 'RATE', label: 'Одна ставка за единицу' },
  { value: 'TIERS', label: 'Ставки по интервалам' },
];

/**
 * Поля схемы оплаты (ТЗ №3 §6.1): форма меняется по схеме. Суммы — в KZT
 * строкой; ноль сохраняется, только если его ввели явно.
 */
export function TermFields({
  schemes,
  lockedWorkUnitId,
  onSchemeChange,
}: {
  /** Какие схемы можно выбрать; новая версия не меняет компонент оплаты */
  schemes?: readonly Scheme[];
  /** Единица работы сдельной версии не меняется */
  lockedWorkUnitId?: string;
  onSchemeChange?: () => void;
}) {
  const { control } = useFormContext<TermValuesForm>();
  const { options, workUnits } = useReferences();
  const [scheme, unitMode, tierBasis] = useWatch({
    control,
    name: ['scheme', 'unitMode', 'tierBasis'],
  });
  const fields = TERM_FIELDS[scheme];
  return (
    <>
      <SelectField
        control={control}
        name="scheme"
        label="Схема оплаты"
        required
        options={options('paymentScheme').filter(
          ({ value }) => !schemes || schemes.includes(value as Scheme),
        )}
        onSelect={onSchemeChange}
      />
      {scheme === 'MANUAL' && (
        <p className="hint">
          Ставка согласуется индивидуально: сумма не обязательна, итог
          фиксируется при назначении на проект.
        </p>
      )}
      {(fields.fixed || fields.project) && (
        <FieldRow>
          {fields.fixed && (
            <MoneyField
              control={control}
              name="fixedAmount"
              label={
                fields.fixed === 'reference'
                  ? 'Справочная сумма'
                  : 'Оклад в месяц'
              }
              required={fields.fixed === 'required'}
            />
          )}
          {fields.project && (
            <MoneyField
              control={control}
              name="perProjectAmount"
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
          placeholder="Не распределяется"
        />
      )}
      {fields.unit && (
        <>
          <FieldRow>
            <SelectField
              control={control}
              name="workUnitId"
              label="Единица работы"
              required
              options={
                lockedWorkUnitId
                  ? selectable(
                      workUnits.filter(({ id }) => id === lockedWorkUnitId),
                      lockedWorkUnitId,
                      '',
                    ).slice(1)
                  : selectable(workUnits, undefined, 'Выберите единицу')
              }
            />
            <SelectField
              control={control}
              name="unitMode"
              label="Ставка"
              required
              options={UNIT_MODES}
            />
          </FieldRow>
          {unitMode === 'RATE' ? (
            <MoneyField
              control={control}
              name="unitRate"
              label="Сумма за единицу"
              required
            />
          ) : (
            <>
              <TierBasisField />
              {tierBasis === 'VOLUME' && (
                <SelectField
                  control={control}
                  name="tierUnitId"
                  label="Единица диапазона"
                  options={selectable(
                    workUnits,
                    undefined,
                    'Та же, что единица работы',
                  )}
                />
              )}
              <TierFields />
            </>
          )}
        </>
      )}
      <TextAreaField
        control={control}
        name="comment"
        label={scheme === 'MANUAL' ? 'Как согласуется ставка' : 'Комментарий'}
        required={scheme === 'MANUAL'}
        maxLength={500}
      />
    </>
  );
}
