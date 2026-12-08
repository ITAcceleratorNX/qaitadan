import {
  useController,
  type Control,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import type { SelectOption } from './Select';

/** Несколько значений из списка: например, направления сотрудника. */
export function CheckboxGroupField<T extends FieldValues>({
  control,
  name,
  label,
  options,
}: {
  control: Control<T>;
  name: Path<T>;
  label: string;
  options: SelectOption[];
}) {
  const { field, fieldState } = useController({ control, name });
  const selected = (field.value as string[] | undefined) ?? [];
  return (
    <fieldset
      className="check-group"
      aria-invalid={fieldState.error ? true : undefined}
    >
      <legend>{label}</legend>
      {options.map(({ value, label: optionLabel }) => (
        <label className="check-line" key={value}>
          <input
            type="checkbox"
            checked={selected.includes(value)}
            onChange={(event) => {
              field.onChange(
                event.target.checked
                  ? [...selected, value]
                  : selected.filter((other) => other !== value),
              );
            }}
          />
          {optionLabel}
        </label>
      ))}
      {fieldState.error?.message && (
        <div className="field-error">{fieldState.error.message}</div>
      )}
    </fieldset>
  );
}
