import { useId } from 'react';
import { today } from '../lib/format';
import { Button } from './Button';

/**
 * Выбор даты, на которую показываются действующие версии. Значение — YYYY-MM-DD,
 * его без изменений передают в параметр date запроса: выбор делает backend.
 */
export function AsOfDate({
  value,
  onChange,
  label = 'На дату',
}: {
  value: string;
  onChange: (date: string) => void;
  label?: string;
}) {
  const id = useId();
  const current = today();
  return (
    <div className="as-of-date">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="date"
        value={value}
        required
        onChange={(event) => {
          // Пустое поле браузера — не дата: остаёмся на сегодня
          onChange(event.target.value || current);
        }}
      />
      {value !== current && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            onChange(current);
          }}
        >
          Сегодня
        </Button>
      )}
    </div>
  );
}
