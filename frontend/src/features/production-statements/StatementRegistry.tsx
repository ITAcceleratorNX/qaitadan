import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterBar, FilterSelect } from '../../shared/ui/FilterBar';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { SourceFilters } from '../production-payroll/SourceFilters';
import { useReferences } from '../references/ReferencesContext';
import {
  statementsApi,
  versionKey,
  type Statement,
  type StatementRecipient,
  type VersionRef,
} from './api';
import { SelectionTotals } from './SelectionTotals';
import { StatementRecipientModal } from './StatementRecipientModal';
import { StatementRecipients } from './StatementRecipients';
import { ISSUES, type StatementParams } from './useStatementParams';

/** Строки одной версии: отбор, сотрудники и партнёры отдельно, расшифровка получателя. */
export function StatementRegistry({
  statement,
  version,
  params,
}: {
  statement: Statement;
  version: VersionRef;
  params: StatementParams;
}) {
  const { can } = useAuth();
  const [opened, setOpened] = useState<StatementRecipient>();
  const { filter } = params;
  const selection = useQuery({
    ...SENSITIVE,
    queryKey: [...versionKey(version), 'selection', filter],
    queryFn: ({ signal }) => statementsApi.selection(version, filter, signal),
  });
  if (selection.error) return <ProtectedError error={selection.error} />;
  const { employees, partners } = selection.data ?? {};
  const isEmpty =
    employees?.recipientCount === 0 && partners?.recipientCount === 0;
  const table = {
    version,
    filter,
    onOpen: can('accrual.basis.read') ? setOpened : undefined,
  };
  return (
    <>
      <Filters version={version} params={params} />
      {selection.isPending && <Loading />}
      {selection.data && params.isFiltered && !isEmpty && (
        <SelectionTotals selection={selection.data} />
      )}
      {isEmpty && (
        <EmptyState
          title={params.isFiltered ? 'Ничего не нашлось' : 'Строк нет'}
          description={
            params.isFiltered
              ? 'По выбранным фильтрам строк нет. Измените или сбросьте их.'
              : 'За месяц в направлении нет начислений.'
          }
        />
      )}
      {Boolean(employees?.recipientCount) && (
        <StatementRecipients title="Сотрудники" type="EMPLOYEE" {...table} />
      )}
      {Boolean(partners?.recipientCount) && (
        <StatementRecipients title="Партнёры" type="PARTNER" {...table} />
      )}
      {opened && (
        <StatementRecipientModal
          statement={statement}
          version={version}
          projectId={filter.projectId}
          recipient={opened}
          onClose={() => {
            setOpened(undefined);
          }}
        />
      )}
    </>
  );
}

function Filters({
  version,
  params,
}: {
  version: VersionRef;
  params: StatementParams;
}) {
  const { options } = useReferences();
  const { data } = useQuery({
    ...SENSITIVE,
    queryKey: [...versionKey(version), 'options'],
    queryFn: ({ signal }) => statementsApi.options(version, signal),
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
        label="Строки"
        any="Все строки"
        value={params.show}
        onChange={(show) => {
          params.set({ show });
        }}
        options={[
          { value: ISSUES, label: 'С замечаниями' },
          ...options('payrollStatementSection'),
        ]}
      />
    </FilterBar>
  );
}
