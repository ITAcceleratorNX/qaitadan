import { useFormContext, useWatch } from 'react-hook-form';
import type { PaymentTermDto } from '../../shared/api/schema';
import { DecimalField, FieldRow, SelectField } from '../../shared/ui/form';
import { useReferences, type EnumName } from '../references/ReferencesContext';
import { hasRate, usesPercent, type PayRulesForm } from './payRules';

const LATER = { value: '', label: 'Уточнить позже' };
const PROLONGATION = [
  { value: 'NO', label: 'Не начисляется' },
  { value: 'YES', label: 'Начисляется' },
  LATER,
];

/**
 * Правила ставки (ТЗ Production 3.1 §3): период, процент, превышение и комиссия. Правило
 * можно не выбирать: условия сохранятся, а расчёт попросит его уточнить.
 */
export function PayRulesFields() {
  const { control } = useFormContext<
    PayRulesForm & { scheme: PaymentTermDto['scheme'] }
  >();
  const { options } = useReferences();
  const [scheme, source] = useWatch({
    control,
    name: ['scheme', 'payPercentSource'],
  });
  const choices = (name: EnumName) => [...options(name), LATER];
  if (scheme === 'COMMISSION')
    return (
      <>
        <FieldRow>
          <DecimalField
            control={control}
            name="commissionPercent"
            label="Процент комиссии"
            required
          />
          <SelectField
            control={control}
            name="commissionBase"
            label="С какой суммы"
            options={choices('commissionBase')}
          />
        </FieldRow>
        <FieldRow>
          <SelectField
            control={control}
            name="commissionEvent"
            label="Когда начисляется"
            options={choices('commissionEvent')}
          />
          <SelectField
            control={control}
            name="commissionOnProlongation"
            label="За продление проекта"
            options={PROLONGATION}
          />
        </FieldRow>
      </>
    );
  if (!hasRate(scheme)) return null;
  return (
    <>
      <FieldRow>
        <SelectField
          control={control}
          name="rateBasis"
          label="За что ставка"
          options={choices('paymentRateBasis')}
        />
        <SelectField
          control={control}
          name="payPercentSource"
          label="Процент для оплаты"
          options={choices('payPercentSource')}
        />
      </FieldRow>
      {usesPercent(source) && (
        <SelectField
          control={control}
          name="overLimitRule"
          label="Если процент выше 100"
          options={choices('overLimitRule')}
        />
      )}
    </>
  );
}
