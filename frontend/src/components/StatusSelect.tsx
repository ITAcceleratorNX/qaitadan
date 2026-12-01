import type { StatusFilter } from '../api/references';
import { Select } from './Select';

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
      onChange={(status) => onChange(status as StatusFilter)}
      options={[
        { value: 'active', label: 'Активные' },
        { value: 'archived', label: 'Архив' },
        { value: 'all', label: 'Все' },
      ]}
    />
  );
}
