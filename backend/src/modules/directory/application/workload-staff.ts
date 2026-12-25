import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import {
  type PageRequest,
  pageWindow,
  searchFilter,
  toPage,
} from '../../../platform/http/page';
import type { BusinessDate } from '../../../platform/time/business-date';
import { CapacityNormsService } from './capacity-norms.service';

export interface WorkloadStaffFilter extends PageRequest {
  readonly directionId?: string;
  readonly q?: string;
  readonly employeeId?: string;
  /** Уже отобранные сотрудники; область читателя всё равно проверяется. */
  readonly employeeIds?: readonly string[];
}
export interface WorkloadNormQuery {
  readonly employeeId: string;
  readonly specializationId: string;
  readonly directionId: string;
  readonly metric: 'MAX_ACTIVE_PROJECTS' | 'UNITS_PER_MONTH';
  readonly workUnitId?: string;
  readonly date: BusinessDate;
}
export interface WorkloadNorm {
  readonly value: string | null;
  readonly minValue: string | null;
  readonly maxValue: string | null;
}

/** Условия области `workload.read` для карточек сотрудников (без типов Prisma в слое). */
type StaffScope =
  | { directions: { some: { directionId: { in: string[] } } } }
  | { id: string }
  | { managerUserId: string };

/**
 * Сотрудники для загрузки (ADR-28 D5): исполнители проектов в области `workload.read` —
 * все в направлении, своя команда или только своя карточка.
 */
@Injectable()
export class WorkloadStaff {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly norms: CapacityNormsService,
  ) {}
  async list(access: AccessContext, filter: WorkloadStaffFilter) {
    const where = {
      AND: [
        scopeWhere<StaffScope>(access, P.WORKLOAD_READ, {
          direction: (ids) => ({
            directions: { some: { directionId: { in: ids } } },
          }),
          scopes: {
            SELF: ({ employeeId }) => (employeeId ? { id: employeeId } : null),
            TEAM: ({ userId }) => ({ managerUserId: userId }),
          },
        }),
        {
          isActive: true,
          isProjectPerformer: true,
          anonymizedAt: null,
          id:
            filter.employeeId ??
            (filter.employeeIds && { in: [...filter.employeeIds] }),
          fullName: searchFilter(filter.q),
        },
        ...(filter.directionId
          ? [{ directions: { some: { directionId: filter.directionId } } }]
          : []),
      ],
    };
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.employee.findMany({
        where,
        select: { id: true, fullName: true },
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      db.employee.count({ where }),
    ]);
    return toPage(rows, total, filter);
  }
  /** Применимый норматив: личный, затем базовый, версия на дату; `null` — «Не задано». */
  async norm(
    access: AccessContext,
    query: WorkloadNormQuery,
  ): Promise<WorkloadNorm | null> {
    const norm = await this.norms.findApplicable(access, {
      ...query,
      context: 'EMPLOYEE',
    });
    return norm
      ? { value: norm.value, minValue: norm.minValue, maxValue: norm.maxValue }
      : null;
  }
}
