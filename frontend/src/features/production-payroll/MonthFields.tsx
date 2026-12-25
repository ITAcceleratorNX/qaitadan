import { today } from '../../shared/lib/format';
import { Select } from '../../shared/ui/Select';
import { monthOf, monthOptions } from '../accruals/format';

/** Месяц и направление: общие для начислений и ведомостей. Одно направление не выбирают. */
export function MonthFields({
  month,
  directionId,
  directions,
  onMonth,
  onDirection,
}: {
  month: string;
  directionId: string;
  directions: readonly { id: string; name: string }[];
  onMonth: (month: string) => void;
  onDirection: (id: string) => void;
}) {
  return (
    <>
      <Select
        aria-label="Месяц"
        value={month}
        onChange={onMonth}
        options={monthOptions(monthOf(today()))}
      />
      {directions.length > 1 && (
        <Select
          aria-label="Направление"
          value={directionId}
          onChange={onDirection}
          options={directions.map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
        />
      )}
    </>
  );
}
