import { Select } from './Select';

/** Фильтр списков справочников: по умолчанию — только действующие. */
export type StatusFilter = 'active' | 'archived' | 'all';

const STATUSES: { value: StatusFilter; label: string }[] = [
  { value: 'active', label: 'Активные' },
  { value: 'archived', label: 'Архив' },
  { value: 'all', label: 'Все' },
];

export function StatusSelect({
  value,
  onChange,
}: {
  value: StatusFilter;
  onChange: (value: StatusFilter) => void;
}) {
  return (
    <Select
      aria-label="Статус"
      value={value}
      onChange={(status) => {
        const chosen = STATUSES.find((option) => option.value === status);
        if (chosen) onChange(chosen.value);
      }}
      options={STATUSES}
    />
  );
}
