import type { StatusListQueryDto } from '../../../platform/http/list-query.dto';
import {
  type PageRequest,
  activeFilter,
  searchFilter,
} from '../../../platform/http/page';
import {
  type DatabaseClient,
  assertSelectable,
} from '../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';

/** Общее у услуг и пакетов: поиск, направление, ответственный и срок действия. */

export interface CatalogFilter extends PageRequest, StatusListQueryDto {
  readonly directionId?: string;
}

/** undefined — не менять, null — очистить. */
export interface CatalogFields {
  readonly name: string;
  readonly description?: string | null;
  /** null — подходит всем направлениям. */
  readonly directionId?: string | null;
  readonly responsibleEmployeeId?: string | null;
  readonly validFrom?: BusinessDate | null;
  readonly validTo?: BusinessDate | null;
}

export const REFERENCE_SELECT = {
  select: { id: true, code: true, name: true },
} as const;

export const CATALOG_SELECT = {
  id: true,
  name: true,
  code: true,
  description: true,
  direction: REFERENCE_SELECT,
  validFrom: true,
  validTo: true,
  responsibleEmployee: {
    select: { id: true, fullName: true, category: true, position: true },
  },
  isActive: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** id в конце: порядок однозначный, записи не теряются между страницами. */
export const CATALOG_ORDER = [{ name: 'asc' }, { id: 'asc' }] as const;

interface CatalogLinks {
  readonly direction: { readonly id: string } | null;
  readonly responsibleEmployee: { readonly id: string } | null;
}

/** Общие услуги и пакеты (без направления) подходят каждому направлению. */
export function catalogWhere({ q, status, directionId }: CatalogFilter) {
  const matches = searchFilter(q);
  return {
    isActive: activeFilter(status),
    AND: [
      matches ? { OR: [{ name: matches }, { description: matches }] } : {},
      directionId ? { OR: [{ directionId }, { directionId: null }] } : {},
    ],
  };
}

export async function assertCatalogLinks(
  db: DatabaseClient,
  { directionId, responsibleEmployeeId }: Partial<CatalogFields>,
  before?: CatalogLinks,
): Promise<void> {
  await assertSelectable(
    db.direction,
    'DIRECTION_NOT_AVAILABLE',
    [directionId],
    [before?.direction?.id],
  );
  await assertSelectable(
    db.employee,
    'EMPLOYEE_NOT_AVAILABLE',
    [responsibleEmployeeId],
    [before?.responsibleEmployee?.id],
  );
}

/** Даты для колонок date; остальные поля передаются в Prisma как есть. */
export function toCatalogData<T extends Partial<CatalogFields>>(fields: T) {
  const { validFrom, validTo } = fields;
  return {
    ...fields,
    validFrom: validFrom && businessDateToUtc(validFrom),
    validTo: validTo && businessDateToUtc(validTo),
  };
}

export function toPeriodView(record: {
  readonly validFrom: Date | null;
  readonly validTo: Date | null;
}) {
  return {
    validFrom: record.validFrom && utcToBusinessDate(record.validFrom),
    validTo: record.validTo && utcToBusinessDate(record.validTo),
  };
}

/**
 * Состояние для журнала. Вместо ответственного — только id: после обезличивания его имя
 * не должно остаться в истории услуг и пакетов (§12.4).
 */
export function toCatalogAudit<T extends CatalogLinks>({
  responsibleEmployee,
  ...state
}: T) {
  return { ...state, responsibleEmployeeId: responsibleEmployee?.id ?? null };
}
