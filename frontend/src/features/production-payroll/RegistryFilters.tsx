import { useQuery } from '@tanstack/react-query';
import { SENSITIVE } from '../../shared/api/sensitive';
import { FilterBar, FilterSelect } from '../../shared/ui/FilterBar';
import { useReferences } from '../references/ReferencesContext';
import { productionPayrollApi, runKey } from './api';
import { DIVERGES, type RegistryParams } from './useRegistryParams';

/** Проект, получатель и статус. Варианты — из самой версии: пустых отборов в них нет. */
export function RegistryFilters({
  runId,
  params,
}: {
  runId: string;
  params: RegistryParams;
}) {
  const { options } = useReferences();
  const { data } = useQuery({
    ...SENSITIVE,
    queryKey: [...runKey(runId), 'options'],
    queryFn: ({ signal }) => productionPayrollApi.options(runId, signal),
  });
  return (
    <FilterBar onReset={params.isFiltered ? params.reset : undefined}>
      <FilterSelect
        label="Проект"
        any="Все проекты"
        value={params.project}
        onChange={(project) => {
          params.set({ project });
        }}
        options={(data?.projects ?? []).map(({ id, name }) => ({
          value: id,
          label: name,
        }))}
      />
      <FilterSelect
        label="Сотрудник или партнёр"
        any="Все получатели"
        value={params.person}
        onChange={(person) => {
          params.set({ person });
        }}
        options={(data?.recipients ?? []).map(({ id, name, type }) => ({
          value: id,
          label: type === 'PARTNER' ? `${name} (партнёр)` : name,
        }))}
      />
      <FilterSelect
        label="Статус начислений"
        any="Все статусы"
        value={params.state}
        onChange={(state) => {
          params.set({ state });
        }}
        options={[
          ...options('payrollLineState'),
          { value: DIVERGES, label: 'Расходится с утверждённой' },
        ]}
      />
    </FilterBar>
  );
}
