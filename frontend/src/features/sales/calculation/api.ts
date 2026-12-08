import { api, unwrap } from '../../../shared/api/client';
import type { CalculationFieldsDto } from '../../../shared/api/schema';

/** Ключ кэша расчётов сделки: после сохранения история и итоги загружаются заново. */
export const calculationsKey = (dealId: string) =>
  ['calculations', dealId] as const;

const deal = (dealId: string) => ({ params: { path: { dealId } } });
const byId = (id: string) => ({ params: { path: { id } } });

/** Калькулятор проекта: итоги всегда считает сервер, клиент передаёт только состав. */
export const calculationsApi = {
  context: (dealId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/deals/{dealId}/calculation-context', {
        ...deal(dealId),
        signal,
      }),
    ),
  list: (dealId: string, signal?: AbortSignal) =>
    unwrap(
      api.GET('/api/v1/deals/{dealId}/calculations', {
        ...deal(dealId),
        signal,
      }),
    ),
  preview: (dealId: string, body: CalculationFieldsDto, signal?: AbortSignal) =>
    unwrap(
      api.POST('/api/v1/deals/{dealId}/calculations/preview', {
        ...deal(dealId),
        body,
        signal,
      }),
    ),
  create: (dealId: string, body: CalculationFieldsDto) =>
    unwrap(
      api.POST('/api/v1/deals/{dealId}/calculations', {
        ...deal(dealId),
        body,
      }),
    ),
  replace: (id: string, version: number, body: CalculationFieldsDto) =>
    unwrap(
      api.PUT('/api/v1/calculations/{id}', {
        ...byId(id),
        body: { ...body, version },
      }),
    ),
  fix: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/calculations/{id}/fix', {
        ...byId(id),
        body: { version },
      }),
    ),
};
