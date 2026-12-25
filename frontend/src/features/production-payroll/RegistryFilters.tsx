import { useQuery } from '@tanstack/react-query';
import { SENSITIVE } from '../../shared/api/sensitive';
import { FilterBar, FilterSelect } from '../../shared/ui/FilterBar';
import { useReferences } from '../references/ReferencesContext';
import { productionPayrollApi, runKey } from './api';
import { SourceFilters } from './SourceFilters';
import { DIVERGES, type RegistryParams } from './useRegistryParams';

/** Проект, получатель и статус начислений. */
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
      <SourceFilters
        options={data}
        project={params.project}
        person={params.person}
        onChange={params.set}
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
