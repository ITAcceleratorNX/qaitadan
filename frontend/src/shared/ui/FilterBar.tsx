import type { ReactNode } from 'react';
import { Button, IconButton } from './Button';
import { Icon } from './Icon';
import { Select, type SelectOption } from './Select';

/** Поле поиска: иконка, подпись для диктора и кнопка очистки. */
export function SearchField({
  label,
  value,
  onChange,
  placeholder = label,
}: {
  /** «Поиск по услугам» — и подпись, и подсказка в поле */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search-field">
      <Icon name="search" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {value && (
        <IconButton
          icon="close"
          label="Очистить поиск"
          variant="ghost"
          size="sm"
          onClick={() => {
            onChange('');
          }}
        />
      )}
    </div>
  );
}

/**
 * Строка над списком: слева поиск и фильтры, справа действия раздела.
 * «Сбросить» появляется, когда фильтры отличаются от исходных.
 */
export function FilterBar({
  children,
  actions,
  onReset,
}: {
  children?: ReactNode;
  actions?: ReactNode;
  /** Есть только при изменённых фильтрах */
  onReset?: () => void;
}) {
  return (
    <div className="filter-bar">
      <div className="filter-bar-fields">
        {children}
        {onReset && (
          <Button variant="ghost" size="sm" icon="close" onClick={onReset}>
            Сбросить
          </Button>
        )}
      </div>
      {actions && <div className="filter-bar-actions">{actions}</div>}
    </div>
  );
}

/** Фильтр-список с пунктом «любое значение»; без вариантов не показывается. */
export function FilterSelect({
  label,
  value,
  onChange,
  any,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  any: string;
  options: SelectOption[];
}) {
  if (options.length === 0) return null;
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={onChange}
      options={[{ value: '', label: any }, ...options]}
    />
  );
}
