import { queryOptions } from '@tanstack/react-query';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { payrollRulesApi } from './api';

/** Правила месяца: для экрана, сравнения с черновиком и основы новой версии. */
export const effectiveRulesQuery = (directionId: string, month: string) =>
  queryOptions({
    ...SENSITIVE,
    queryKey: [...payrollRulesApi.key, 'effective', directionId, month],
    queryFn: ({ signal }) =>
      payrollRulesApi.effective(directionId, month, signal),
  });
