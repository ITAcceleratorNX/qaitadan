import { DayPicker } from '@daypicker/react';
import { ru } from '@daypicker/react/locale/ru';
import '@daypicker/react/style.css';
import { useState, type ComponentProps } from 'react';
import { today } from '../lib/format';
import { IconButton } from './Button';
import { Modal } from './Modal';

type Props = Pick<
  ComponentProps<'input'>,
  | 'id'
  | 'name'
  | 'ref'
  | 'disabled'
  | 'onBlur'
  | 'min'
  | 'max'
  | 'aria-invalid'
  | 'aria-describedby'
> & {
  label: string;
  value: string;
  onValueChange: (date: string) => void;
};

function localDate(value?: string | number) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + 'T12:00:00')
    : undefined;
}

export function DateInput({ label, value, onValueChange, ...input }: Props) {
  const [open, setOpen] = useState(false);
  const min = localDate(input.min);
  const max = localDate(input.max);
  const selected = localDate(value);
  const current = localDate(today());
  const disabled = [
    ...(min ? [{ before: min }] : []),
    ...(max ? [{ after: max }] : []),
  ];
  return (
    <div className="crm-date-input">
      <input
        {...input}
        aria-label={input.id ? undefined : label}
        type="date"
        value={value}
        onChange={(e) => {
          onValueChange(e.currentTarget.value);
        }}
      />
      <IconButton
        variant="ghost"
        icon="calendar"
        label={'Открыть календарь: ' + label}
        disabled={input.disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
        }}
      />
      {open && (
        <Modal
          title={label}
          onClose={() => {
            setOpen(false);
          }}
        >
          <DayPicker
            mode="single"
            locale={ru}
            weekStartsOn={1}
            today={current}
            defaultMonth={selected ?? current}
            selected={selected}
            startMonth={min}
            endMonth={max}
            disabled={disabled}
            labels={{
              labelNext: () => 'Следующий месяц',
              labelPrevious: () => 'Предыдущий месяц',
            }}
            onSelect={(day) => {
              if (day) {
                const month = String(day.getMonth() + 1).padStart(2, '0');
                const date = String(day.getDate()).padStart(2, '0');
                onValueChange(
                  [
                    String(day.getFullYear()).padStart(4, '0'),
                    month,
                    date,
                  ].join('-'),
                );
              }
              setOpen(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
