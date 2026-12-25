import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import { EmptyState } from '../../shared/ui/Feedback';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import {
  productionPayrollApi,
  runKey,
  type MonthState,
  type Recipient,
} from './api';
import { RecipientModal } from './RecipientModal';
import { RecipientsTable } from './RecipientsTable';
import { RegistryFilters } from './RegistryFilters';
import { RegistryTotals } from './RegistryTotals';
import { RemovedLines } from './RemovedLines';
import type { RegistryParams } from './useRegistryParams';

/**
 * Реестр одной версии: фильтры, итоги всей выборки, сотрудники и партнёры отдельно. Всё
 * читается по ID версии, поэтому итог и строки не расходятся, даже если идёт пересчёт.
 */
export function Registry({
  runId,
  isCurrent,
  state,
  params,
}: {
  runId: string;
  isCurrent: boolean;
  state: MonthState;
  params: RegistryParams;
}) {
  const { can } = useAuth();
  const [opened, setOpened] = useState<Recipient>();
  const { filter } = params;
  const totals = useQuery({
    ...SENSITIVE,
    queryKey: [...runKey(runId), 'totals', filter],
    queryFn: ({ signal }) => productionPayrollApi.totals(runId, filter, signal),
  });
  if (totals.error) return <ProtectedError error={totals.error} />;
  const canExplain = can('accrual.basis.read');
  const table = { runId, filter, onOpen: canExplain ? setOpened : undefined };
  const { employees, partners } = totals.data ?? {};
  const isEmpty =
    employees?.recipientCount === 0 && partners?.recipientCount === 0;
  return (
    <>
      <RegistryFilters runId={runId} params={params} />
      {totals.isPending && <Loading />}
      {totals.data && !isEmpty && (
        <RegistryTotals
          totals={totals.data}
          hasSalary={filter.projectId === undefined}
        />
      )}
      {isEmpty && (
        <EmptyState
          title={params.isFiltered ? 'Ничего не нашлось' : 'Начислений нет'}
          description={
            params.isFiltered
              ? 'По выбранным фильтрам строк нет. Измените или сбросьте их.'
              : 'За месяц в направлении нет окладов, проектов и принятых работ.'
          }
        />
      )}
      {Boolean(employees?.recipientCount) && (
        <RecipientsTable title="Сотрудники" type="EMPLOYEE" {...table} />
      )}
      {Boolean(partners?.recipientCount) && (
        <RecipientsTable title="Партнёры" type="PARTNER" {...table} />
      )}
      {canExplain && (
        <RemovedLines
          runId={runId}
          filter={{
            ...(filter.projectId && { projectId: filter.projectId }),
            ...(filter.employeeId && { employeeId: filter.employeeId }),
          }}
        />
      )}
      {opened && (
        <RecipientModal
          runId={runId}
          month={state.month}
          projectId={filter.projectId}
          recipient={opened}
          access={state}
          canEdit={isCurrent && state.periodStatus === 'OPEN'}
          canAdjust={isCurrent && state.canAdjust}
          onClose={() => {
            setOpened(undefined);
          }}
        />
      )}
    </>
  );
}
