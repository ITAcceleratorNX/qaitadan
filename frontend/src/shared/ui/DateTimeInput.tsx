import { useState, type ComponentProps } from 'react';
import { DateInput } from './DateInput';

type Props = Pick<
  ComponentProps<'input'>,
  'id' | 'name' | 'ref' | 'disabled' | 'onBlur' | 'aria-invalid'
> & {
  label: string;
  /** Как у datetime-local: YYYY-MM-DDTHH:mm или пустая строка */
  value: string;
  onValueChange: (value: string) => void;
  'aria-describedby'?: string;
};

/**
 * Дата и время: дата — тем же полем с календарём, что и DateInput, время — отдельным полем.
 * Нативный datetime-local выглядит и выбирается иначе в каждом браузере. Значение то же,
 * что у datetime-local, поэтому схемы форм не меняются.
 */
export function DateTimeInput({
  label,
  value,
  onValueChange,
  ...input
}: Props) {
  const [date = '', time = ''] = value ? value.split('T') : [];
  // Время без даты не уходит в значение формы, но и не теряется, пока дату не выбрали
  const [draftTime, setDraftTime] = useState('');
  const shownTime = date ? time.slice(0, 5) : draftTime;
  const change = (nextDate: string, nextTime: string) => {
    setDraftTime(nextTime);
    onValueChange(nextDate ? `${nextDate}T${nextTime || '00:00'}` : '');
  };
  return (
    <div className="crm-datetime-input">
      <DateInput
        {...input}
        label={label}
        value={date}
        onValueChange={(nextDate) => {
          change(nextDate, shownTime);
        }}
      />
      <input
        type="time"
        aria-label={`${label}: время`}
        aria-describedby={input['aria-describedby']}
        aria-invalid={input['aria-invalid']}
        disabled={input.disabled}
        value={shownTime}
        onBlur={input.onBlur}
        onChange={(event) => {
          change(date, event.currentTarget.value);
        }}
      />
    </div>
  );
}
