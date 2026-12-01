import { api } from './client';
import { toQuery, type Page, type PageRequest } from './page';

export type StatusFilter = 'active' | 'archived' | 'all';

export type Reference = {
  id: string;
  code: string;
  name: string;
};

export type WorkUnit = Reference & { isActive: boolean };

export type Direction = WorkUnit & { color: string };

/** Подписи постоянных значений: { serviceType: [{ code, labelRu }] }. */
export type EnumLabels = Record<string, { code: string; labelRu: string }[]>;

/** Вместе с архивными: они могут остаться в уже созданных записях. */
export function listDirections(page: PageRequest) {
  return api<Page<Direction>>(
    `/references/directions${toQuery({ status: 'all', ...page })}`,
  );
}

export function listWorkUnits(page: PageRequest) {
  return api<Page<WorkUnit>>(
    `/references/work-units${toQuery({ status: 'all', ...page })}`,
  );
}

export function getEnumLabels() {
  return api<EnumLabels>('/references/enums');
}
