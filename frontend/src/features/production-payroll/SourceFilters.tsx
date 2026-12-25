import { FilterSelect } from '../../shared/ui/FilterBar';
import type { ProductionStatementOptionsResponse } from '../../shared/api/schema';

/** Проект и получатель. Варианты — из самой версии: пустых отборов в них нет. */
export function SourceFilters({
  options,
  project,
  person,
  onChange,
}: {
  options: ProductionStatementOptionsResponse | undefined;
  project: string;
  person: string;
  onChange: (values: { project?: string; person?: string }) => void;
}) {
  return (
    <>
      <FilterSelect
        label="Проект"
        any="Все проекты"
        value={project}
        onChange={(value) => {
          onChange({ project: value });
        }}
        options={(options?.projects ?? []).map(({ id, name }) => ({
          value: id,
          label: name,
        }))}
      />
      <FilterSelect
        label="Сотрудник или партнёр"
        any="Все получатели"
        value={person}
        onChange={(value) => {
          onChange({ person: value });
        }}
        options={(options?.recipients ?? []).map(({ id, name, type }) => ({
          value: id,
          label: type === 'PARTNER' ? `${name} (партнёр)` : name,
        }))}
      />
    </>
  );
}
