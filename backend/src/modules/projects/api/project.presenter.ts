import {
  boundedSegments,
  type PinnedPaymentTerm,
  segmentOn,
  type AssignmentReadiness,
} from '../../finance';
import { type AccessContext, P } from '../../../access/policy';
import { periodStatus } from '../domain/project-policy';
import type {
  ProjectRecord,
  PeriodRecord,
  ScopeItemRecord,
  AssignmentRecord,
} from '../application/project.types';
export function fullProject(access: AccessContext, p: ProjectRecord) {
  return access.allows(P.PROJECT_READ, p.directionId, { ASSIGNED: p.assigned });
}
function distribution(access: AccessContext, p: ProjectRecord) {
  return (
    !!p.handedOverAt &&
    p.rules.teamAssignmentMode === 'TEAM_LEADS' &&
    access.allows(P.PROJECT_DISTRIBUTION_READ, p.directionId, {})
  );
}
export function presentProject(access: AccessContext, p: ProjectRecord) {
  const full = fullProject(access, p);
  const details = full || distribution(access, p);
  return {
    id: p.id,
    ...(details
      ? {
          name: p.name,
          client: { id: p.clientId, name: p.clientName },
          directionId: p.directionId,
          status: p.status,
          startDate: p.startDate,
          endDate: p.endDate,
          version: p.version,
          rules: {
            requiresStrategySession: p.rules.requiresStrategySession,
            teamAssignmentMode: p.rules.teamAssignmentMode,
            adwavePay: p.rules.adwavePay,
          },
          // Тимлиду нужно и в проекте «для взятия»: по нему он берёт проект
          handedOverAt: p.handedOverAt,
          latestPeriod: p.latestPeriod
            ? presentPeriod(access, p.latestPeriod, p)
            : null,
        }
      : {}),
    ...(full
      ? {
          dealId: p.dealId,
          contractId: p.contractId,
          description: p.description,
          code: p.code,
          responsibleUserId: p.responsibleUserId,
          responsibleName: p.responsibleName,
          complexityLevelId: p.complexityLevelId,
          complexity: {
            levelId: p.complexityLevelId,
            name: p.complexityName,
            comment: p.complexityComment,
            assessedAt: p.complexityAssessedAt,
            assessedById: p.complexityAssessedById,
          },
          teamConfirmedAt: p.teamConfirmedAt,
          strategySession: p.strategySession,
          ...(access.allows(P.TEAM_READ, p.directionId, {
            ASSIGNED: p.assigned,
          })
            ? { team: p.team }
            : {}),
          launchedAt: p.launchedAt,
          closedAt: p.closedAt,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        }
      : {}),
    ...(!details &&
    access.allows(P.PROJECT_LINK_READ, p.directionId, { ASSIGNED: p.assigned })
      ? { contractId: p.contractId }
      : {}),
  };
}
/** Весь объём проекта, а не только свои позиции. */
export function seesAllScope(access: AccessContext, p: ProjectRecord) {
  return (
    access.allows(P.PROJECT_SCOPE_ALL_READ, p.directionId, {
      ASSIGNED: p.assigned,
    }) || distribution(access, p)
  );
}
export function presentScopeItem(
  access: AccessContext,
  item: ScopeItemRecord,
  p: ProjectRecord,
) {
  const all = seesAllScope(access, p);
  return {
    id: item.id,
    projectPeriodId: item.projectPeriodId,
    name: item.nameSnapshot,
    billingType: item.billingType,
    workUnitId: item.workUnitId,
    plannedVolume: all ? item.plannedVolume : (item.ownVolume ?? null),
    ...(all && item.allocatedVolume !== undefined
      ? {
          allocatedVolume: item.allocatedVolume,
          unallocatedVolume: item.unallocatedVolume ?? null,
        }
      : {}),
    ...(p.assigned || access.allows(P.PROJECT_SCOPE_ALL_READ, p.directionId, {})
      ? { completedVolume: item.completedVolume }
      : {}),
    quantity: item.quantity,
    ...(access.allows(P.PROJECT_FINANCE_READ, p.directionId, {})
      ? {
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
          serviceId: item.serviceId,
          packageId: item.packageId,
          contractItemId: item.contractItemId,
        }
      : {}),
  };
}
export function presentPeriod(
  access: AccessContext,
  row: PeriodRecord,
  p: ProjectRecord,
) {
  const prolongation = access.allows(P.PROLONGATION_READ, p.directionId, {
    ASSIGNED: p.assigned,
  });
  return {
    id: row.id,
    projectId: row.projectId,
    seqNo: row.seqNo,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    status: access.businessDate
      ? periodStatus(row, access.businessDate)
      : row.status,
    version: row.version,
    items: row.items.map((i) => presentScopeItem(access, i, p)),
    ...(prolongation
      ? {
          prolongationDueOn: row.prolongationDueOn,
          prolongationResult: row.prolongationResult,
          refusalReasonId: row.refusalReasonId,
          refusalComment: row.refusalComment,
          decidedById: row.decidedById,
          decidedAt: row.decidedAt,
          previousPeriodId: row.previousPeriodId,
        }
      : {}),
    ...(access.allows(P.PROJECT_FINANCE_READ, p.directionId, {})
      ? {
          currency: row.currency,
          fxRate: row.fxRate,
          fxRateDate: row.fxRateDate,
          contractVersionId: row.contractVersionId,
          amount: row.amount,
        }
      : {}),
  };
}
/** Назначение в команде; terms — условия оплаты по отрезкам, если читателю они видны. */
export function presentTeamAssignment(
  row: AssignmentRecord,
  terms: ReadonlyMap<string, PinnedPaymentTerm> | null,
  today: string,
) {
  if (!terms) return presentAssignment(row);
  const segments = boundedSegments(row, row.termSegments);
  const pinned = (id: string | null | undefined) =>
    (id && terms.get(id)) || null;
  const paymentTerm = pinned(segmentOn(segments, today)?.paymentTermId);
  return {
    ...presentAssignment(row),
    paymentTerm,
    rateStatus: paymentTerm ? 'AGREED' : 'NOT_AGREED',
    paymentTermSegments: segments.map((segment) => ({
      validFrom: segment.validFrom,
      validTo: segment.validTo,
      paymentTerm: pinned(segment.paymentTermId),
    })),
  };
}
/** Причины и процент — только с правом на условия; остальным видна сама неполнота. */
export function presentReadiness(
  row: AssignmentReadiness | undefined,
  detailed: boolean,
) {
  if (!row) return null;
  const { periodId, readiness, gaps, payPercent } = row;
  return { periodId, readiness, ...(detailed && { gaps, payPercent }) };
}
export function presentAssignment(row: AssignmentRecord) {
  return {
    id: row.id,
    projectId: row.projectId,
    dealId: row.dealId,
    employeeId: row.employeeId,
    employeeName: row.employeeName,
    projectRoleId: row.projectRoleId,
    roleCode: row.roleCode,
    roleName: row.roleName,
    stage: row.stage,
    validFrom: row.validFrom,
    validTo: row.validTo,
    endReason: row.endReason,
    endComment: row.endComment,
    replacedByAssignmentId: row.replacedByAssignmentId,
    sourceAssignmentId: row.sourceAssignmentId,
    transferSourceId: row.transferSourceId,
    sharePercent: row.sharePercent,
    assignedById: row.assignedById,
    version: row.version,
  };
}

/** Итог передачи участия: затронутые назначения и источник ставки. */
export function presentTransfer(result: {
  assignments: readonly AssignmentRecord[];
  rateOriginAssignmentId: string;
}) {
  return {
    assignments: result.assignments.map(presentAssignment),
    rateOriginAssignmentId: result.rateOriginAssignmentId,
  };
}
