import { scopeItemInclude } from './scope-facts';
import { Prisma } from '@prisma/client';
import {
  type AccessContext,
  ownProjectAssignment,
} from '../../../access/policy';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import type {
  ProjectRecord,
  PeriodRecord,
  ScopeItemRecord,
  AssignmentRecord,
} from '../application/project.types';
import { scopeItemsWhere } from './project-scope';
export const PERIOD_INCLUDE = {
  scopeItems: { orderBy: { id: 'asc' }, include: scopeItemInclude() },
  contractVersion: true,
} as const;
export const ASSIGNMENT_INCLUDE = {
  employee: { select: { fullName: true, managerUserId: true } },
  projectRole: { select: { code: true, name: true } },
  terms: {
    select: { id: true, paymentTermId: true, validFrom: true },
    orderBy: { validFrom: 'asc' },
  },
} as const;
export function projectInclude(access: AccessContext) {
  return {
    client: { select: { name: true } },
    complexity: { select: { name: true } },
    responsible: { select: { fullName: true } },
    // Проведённая стратсессия — условие перехода в работу (ADR-27, D2)
    strategySession: {
      select: {
        status: true,
        ownerUserId: true,
        eventId: true,
        heldAt: true,
        heldById: true,
      },
    },
    direction: {
      include: { prolongationOwnerRole: { select: { code: true } } },
    },
    assignments: {
      where: ownProjectAssignment(access),
      select: { id: true },
      take: 1,
    },
    periods: {
      orderBy: { seqNo: 'desc' },
      take: 1,
      include: {
        ...PERIOD_INCLUDE,
        scopeItems: {
          include: scopeItemInclude(access),
          where: scopeItemsWhere(access),
          orderBy: { id: 'asc' },
        },
      },
    },
  } as const;
}
export function toScopeItem(
  row: Prisma.ProjectScopeItemGetPayload<object> & {
    assignments?: readonly { plannedVolume: Prisma.Decimal | null }[];
  },
): ScopeItemRecord {
  return {
    ...row,
    completedVolume: '0',
    ownVolume: row.assignments?.some((a) => a.plannedVolume !== null)
      ? row.assignments
          .reduce(
            (sum, a) => sum.add(a.plannedVolume ?? 0),
            new Prisma.Decimal(0),
          )
          .toString()
      : null,
    quantity: row.quantity.toString(),
    plannedVolume: row.plannedVolume?.toString() ?? null,
    unitPrice: row.unitPrice.toFixed(2),
    totalPrice: row.totalPrice.toFixed(2),
  };
}
export function toPeriod(
  row: Prisma.ProjectPeriodGetPayload<{ include: typeof PERIOD_INCLUDE }>,
): PeriodRecord {
  return {
    ...row,
    startsOn: utcToBusinessDate(row.startsOn),
    endsOn: utcToBusinessDate(row.endsOn),
    prolongationDueOn: utcToBusinessDate(row.prolongationDueOn),
    periodLength: row.contractVersion?.periodLength ?? null,
    periodUnit: row.contractVersion?.periodUnit ?? null,
    currency: row.contractVersion?.currency ?? 'KZT',
    fxRate: row.contractVersion?.fxRate?.toString() ?? null,
    amount: row.contractVersion?.amount.toFixed(2) ?? null,
    fxRateDate: row.contractVersion?.fxRateDate
      ? utcToBusinessDate(row.contractVersion.fxRateDate)
      : null,
    items: row.scopeItems.map(toScopeItem),
    allocations: row.scopeItems.flatMap((i) =>
      i.assignments.map((a) => ({
        ...a,
        plannedVolume: a.plannedVolume?.toString() ?? null,
      })),
    ),
  };
}
export function toProject(
  row: Prisma.ProjectGetPayload<{ include: ReturnType<typeof projectInclude> }>,
): ProjectRecord {
  return {
    ...row,
    clientName: row.client.name,
    complexityName: row.complexity?.name ?? null,
    responsibleName: row.responsible?.fullName ?? null,
    strategySessionHeld: row.strategySession?.status === 'HELD',
    strategySession: row.strategySession,
    // Состав подставляет ProjectReader одним запросом на страницу
    team: { count: 0, members: [] },
    assigned: row.assignments.length > 0,
    startDate: row.startDate && utcToBusinessDate(row.startDate),
    endDate: row.endDate && utcToBusinessDate(row.endDate),
    latestPeriod: row.periods[0] ? toPeriod(row.periods[0]) : null,
    rules: {
      teamAssignmentMode: row.direction.teamAssignmentMode,
      prolongationLeadDays: row.direction.prolongationLeadDays,
      prolongationOwnerRoleId: row.direction.prolongationOwnerRoleId,
      ownerRoleCode: row.direction.prolongationOwnerRole.code,
      requiresStrategySession: row.direction.requiresStrategySession,
      adwavePay: row.direction.adwavePay,
    },
  };
}
export function toAssignment(
  row: Prisma.ProjectAssignmentGetPayload<{
    include: typeof ASSIGNMENT_INCLUDE;
  }>,
): AssignmentRecord {
  return {
    ...row,
    validFrom: utcToBusinessDate(row.validFrom),
    validTo: row.validTo && utcToBusinessDate(row.validTo),
    sharePercent: row.sharePercent.toFixed(4),
    employeeName: row.employee.fullName,
    managerUserId: row.employee.managerUserId,
    roleCode: row.projectRole.code,
    roleName: row.projectRole.name,
    termSegments: row.terms.map((term) => ({
      ...term,
      validFrom: utcToBusinessDate(term.validFrom),
    })),
  };
}
