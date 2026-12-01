import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Select, type SelectOption } from './Select';

type TextFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange'
> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/** Обязательное поле помечено звёздочкой. */
const labelText = (label: string, required?: boolean) =>
  required ? `${label} *` : label;

export function TextField({
  label,
  value,
  onChange,
  required,
  ...input
}: TextFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{labelText(label, required)}</label>
      <input
        {...input}
        id={id}
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** Сумма или объём: в API уходит строкой, без потери точности. */
export function DecimalField({
  fraction = 2,
  ...props
}: TextFieldProps & { fraction?: number }) {
  return <TextField {...props} type="number" min={0} step={10 ** -fraction} />;
}

export function TextAreaField({
  label,
  value,
  onChange,
  required,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{labelText(label, required)}</label>
      <textarea
        id={id}
        value={value}
        required={required}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div className="field">
      <label>{labelText(label, required)}</label>
      <Select
        aria-label={label}
        value={value}
        options={options}
        placeholder={placeholder}
        onChange={onChange}
      />
    </div>
  );
}

/** Два поля в ряд, на телефоне — друг под другом. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <div className="item-row-grid">{children}</div>;
}

export function FormActions({
  error,
  saving,
  onCancel,
  submitLabel = 'Сохранить',
  danger = false,
}: {
  error: string;
  saving: boolean;
  onCancel: () => void;
  submitLabel?: string;
  danger?: boolean;
}) {
  return (
    <>
      {error && (
        <div className="field-error" role="alert">
          {error}
        </div>
      )}
      <div className="modal-actions">
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Отмена
        </button>
        <button
          className={`btn ${danger ? 'btn-danger' : ''}`}
          type="submit"
          disabled={saving}
        >
          {saving ? 'Сохранение…' : submitLabel}
        </button>
      </div>
    </>
  );
}
