import { useFormContext, useWatch } from 'react-hook-form';
import {
  DateField,
  DecimalField,
  FieldRow,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { TARGETS, type TargetForm } from './schema';

/** Значение норматива и дата начала: общие поля нового норматива и версии. */
export function TargetFields() {
  const { control } = useFormContext<TargetForm>();
  const target = useWatch({ control, name: 'target' });
  return (
    <>
      <FieldRow>
        <SelectField
          control={control}
          name="target"
          label="Значение"
          required
          options={[...TARGETS]}
        />
        {target === 'VALUE' && (
          <DecimalField
            control={control}
            name="value"
            label="Ориентир"
            required
          />
        )}
      </FieldRow>
      {target === 'RANGE' && (
        <FieldRow>
          <DecimalField control={control} name="minValue" label="От" required />
          <DecimalField control={control} name="maxValue" label="До" required />
        </FieldRow>
      )}
      <TextAreaField
        control={control}
        name="comment"
        label="Комментарий"
        maxLength={2000}
        required={target === 'COMMENT'}
      />
      <DateField
        control={control}
        name="validFrom"
        label="Действует с"
        required
      />
      <p className="muted-line">
        Норматив — ориентир для планирования, а не лимит. Прежняя версия того же
        норматива закончится накануне и останется в истории.
      </p>
    </>
  );
}
