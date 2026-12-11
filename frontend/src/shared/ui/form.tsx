import { DateInput } from './DateInput';
import { DateTimeInput } from './DateTimeInput';
import type { ReactNode } from 'react';
import { useId, type InputHTMLAttributes } from 'react';
import {
  FormProvider,
  useController,
  useFormContext,
  type Control,
  type FieldValues,
  type Path,
  type UseFormReturn,
} from 'react-hook-form';
import { errorMessage } from '../api/errors';
import { Button } from './Button';
import { Select, type SelectOption } from './Select';
export { CheckboxGroupField } from './CheckboxGroupField';

/**
 * Поля форм на react-hook-form. Имя поля проверяется типом формы: control передаётся явно,
 * поэтому опечатка в name — ошибка компиляции. Правила проверки — в zod-схеме формы.
 */

type Bound<T extends FieldValues> = {
  control: Control<T>;
  name: Path<T>;
  label: string;
  /** Звёздочка у подписи; проверяет схема */
  required?: boolean;
};

/** Обязательное поле помечено звёздочкой. */
const labelText = (label: string, required?: boolean) =>
  required ? `${label} *` : label;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <div className="field-error" id={id}>
      {message}
    </div>
  );
}

type InputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'name' | 'value' | 'onChange' | 'onBlur' | 'required' | 'defaultValue'
>;

export function TextField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  ...input
}: Bound<T> & InputProps) {
  const id = useId();
  const { field, fieldState } = useController({ control, name });
  const error = fieldState.error?.message;
  return (
    <div className="field">
      <label htmlFor={id}>{labelText(label, required)}</label>
      {input.type === 'date' ? (
        <DateInput
          {...field}
          id={id}
          label={label}
          value={field.value ?? ''}
          min={input.min}
          max={input.max}
          disabled={input.disabled}
          onValueChange={field.onChange}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      ) : input.type === 'datetime-local' ? (
        <DateTimeInput
          {...field}
          id={id}
          label={label}
          value={field.value ?? ''}
          disabled={input.disabled}
          onValueChange={field.onChange}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      ) : (
        <input
          {...input}
          {...field}
          id={id}
          value={field.value ?? ''}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      )}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

/** Сумма или объём: остаётся строкой и уходит в API без потери точности. */
export function DecimalField<T extends FieldValues>(
  props: Bound<T> & InputProps,
) {
  return <TextField {...props} inputMode="decimal" autoComplete="off" />;
}

/**
 * Сумма в тенге: строка до копеек, без перевода в число. Пустое поле — «не задано»,
 * ноль сохраняется, только если его ввели явно (ТЗ №3 §4.1).
 */
export function MoneyField<T extends FieldValues>({
  label,
  ...props
}: Bound<T> & InputProps) {
  return <DecimalField {...props} label={`${label}, ₸`} />;
}

/** Дата без времени: значение — строка YYYY-MM-DD, как её ждёт API. */
export function DateField<T extends FieldValues>(
  props: Bound<T> & Pick<InputProps, 'min' | 'max' | 'disabled'>,
) {
  return <TextField {...props} type="date" />;
}

export function TextAreaField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  ...textarea
}: Bound<T> & Pick<InputProps, 'maxLength' | 'disabled'>) {
  const id = useId();
  const { field, fieldState } = useController({ control, name });
  const error = fieldState.error?.message;
  return (
    <div className="field">
      <label htmlFor={id}>{labelText(label, required)}</label>
      <textarea
        {...textarea}
        {...field}
        id={id}
        value={field.value ?? ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

export function SelectField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  options,
  placeholder,
  onSelect,
}: Bound<T> & {
  options: SelectOption[];
  placeholder?: string;
  /** Вызывается после выбора: например, услуга заполняет остальные поля */
  onSelect?: (value: string) => void;
}) {
  const id = useId();
  const { field, fieldState } = useController({ control, name });
  const error = fieldState.error?.message;
  return (
    <div className="field">
      <span className="field-label" id={id}>
        {labelText(label, required)}
      </span>
      <Select
        aria-labelledby={id}
        value={field.value ?? ''}
        options={options}
        placeholder={placeholder}
        onChange={(value) => {
          field.onChange(value);
          onSelect?.(value);
        }}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

export function CheckboxField<T extends FieldValues>({
  control,
  name,
  label,
}: Omit<Bound<T>, 'required'>) {
  const id = useId();
  const {
    field: { value, onChange, ...field },
    fieldState,
  } = useController({ control, name });
  const error = fieldState.error?.message;
  return (
    <>
      <label className="check-line">
        <input
          {...field}
          type="checkbox"
          checked={value === true}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
        />
        {label}
      </label>
      <FieldError id={`${id}-error`} message={error} />
    </>
  );
}

/** Два поля в ряд, на телефоне — друг под другом. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <div className="item-row-grid">{children}</div>;
}

/**
 * Форма: проверяет значения схемой и отправляет их. Ошибка сервера показывается
 * над кнопками, а форма остаётся заполненной.
 */
export function Form<T extends FieldValues>({
  form,
  onSubmit,
  children,
}: {
  form: UseFormReturn<T>;
  onSubmit: (values: T) => Promise<unknown>;
  children: ReactNode;
}) {
  const submit = form.handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (error) {
      form.setError('root.server', { message: errorMessage(error) });
    }
  });
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={(event) => void submit(event)}>
        {children}
      </form>
    </FormProvider>
  );
}

export function FormActions({
  onCancel,
  submitLabel = 'Сохранить',
  danger = false,
  disabled = false,
}: {
  onCancel: () => void;
  submitLabel?: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  const { formState } = useFormContext();
  const serverError = formState.errors.root?.server?.message;
  return (
    <>
      {serverError && (
        <div className="field-error" role="alert">
          {serverError}
        </div>
      )}
      <div className="modal-actions">
        <Button variant="secondary" onClick={onCancel}>
          Отмена
        </Button>
        <Button
          type="submit"
          disabled={disabled}
          variant={danger ? 'danger' : 'primary'}
          loading={formState.isSubmitting}
        >
          {formState.isSubmitting ? 'Сохранение…' : submitLabel}
        </Button>
      </div>
    </>
  );
}
