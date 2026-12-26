import type { EmployeeResponse } from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import { AsOfDate } from '../../shared/ui/AsOfDate';
import { Button } from '../../shared/ui/Button';
import { FilterBar, FilterSelect } from '../../shared/ui/FilterBar';
import { useTermDirections } from './useTermDirections';
import type { TermFilter } from './useTermFilter';

type Option = { id: string; name: string };

/** Из одного варианта выбирать нечего — кроме случая, когда отбор уже пришёл по ссылке. */
const choices = (items: readonly Option[], chosen: string) =>
  items.length > 1 || chosen
    ? items.map(({ id, name }) => ({ value: id, label: name }))
    : [];

/** Отбор условий по специализации, направлению и дню действия. */
export function TermFilters({
  employee,
  filter,
}: {
  employee: EmployeeResponse;
  filter: TermFilter;
}) {
  const { date, setDate, specializationId, directionId } = filter;
  const { ordinary } = useTermDirections(employee);
  return (
    <>
      <FilterBar
        actions={
          <>
            {date ? (
              <AsOfDate value={date} onChange={setDate} />
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDate(today());
                }}
              >
                Действующие на дату
              </Button>
            )}
            {date && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDate('');
                }}
              >
                Все версии
              </Button>
            )}
          </>
        }
      >
        <FilterSelect
          label="Специализация"
          any="Все специализации"
          value={specializationId}
          onChange={filter.setSpecializationId}
          options={choices(employee.specializations, specializationId)}
        />
        <FilterSelect
          label="Направление"
          any="Все направления"
          value={directionId}
          onChange={filter.setDirectionId}
          options={choices(ordinary, directionId)}
        />
      </FilterBar>
      {(specializationId || directionId) && (
        <p className="hint">
          Показаны и общие условия: они действуют там, где нет более точных.
        </p>
      )}
    </>
  );
}
