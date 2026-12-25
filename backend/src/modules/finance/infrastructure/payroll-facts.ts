import type { Prisma } from '@prisma/client';
import type { DatabaseClient } from '../../../platform/records';
import { toBusinessDate } from '../../../platform/time/business-date';
import type {
  AcceptedResult,
  ScopeVolume,
} from '../application/payroll-input-sources';

/** Условие по списку ID; не задан — без ограничения. */
export const among = (ids: readonly string[] | undefined) =>
  ids && { in: [...new Set(ids)] };

/** План, принятое и резерв назначений по позициям периодов. */
export async function scopeVolumes(
  db: DatabaseClient,
  assignmentIds: readonly string[],
  periodIds: readonly string[],
): Promise<ScopeVolume[]> {
  if (!assignmentIds.length) return [];
  // Резерв считает та же функция базы, что и ограничение объёма задач
  const rows = await db.$queryRaw<
    (Omit<
      ScopeVolume,
      'contractPlan' | 'personalPlan' | 'accepted' | 'reserved'
    > & {
      contractPlan: Prisma.Decimal | null;
      personalPlan: Prisma.Decimal | null;
      accepted: Prisma.Decimal;
      reserved: Prisma.Decimal;
    })[]
  >`
      SELECT sa.assignment_id AS "assignmentId", si.project_period_id AS "periodId",
        si.id AS "scopeItemId", si.name_snapshot AS "itemName", si.work_unit_id AS "workUnitId",
        si.planned_volume AS "contractPlan", sa.planned_volume AS "personalPlan",
        done.volume AS "accepted",
        task_volume_committed(si.id, sa.assignment_id) - done.volume AS "reserved"
      FROM project_scope_item_assignments sa
      JOIN project_scope_items si ON si.id = sa.scope_item_id
      CROSS JOIN LATERAL (
        SELECT COALESCE(sum(a.accepted_volume), 0) AS volume FROM task_acceptances a
        WHERE a.scope_item_id = si.id AND a.assignment_id = sa.assignment_id
      ) done
      WHERE sa.assignment_id = ANY(${[...new Set(assignmentIds)]}::uuid[])
        AND si.project_period_id = ANY(${[...new Set(periodIds)]}::uuid[])
      ORDER BY si.name_snapshot, si.id`;
  return rows.map((row) => ({
    ...row,
    contractPlan: row.contractPlan?.toString() ?? null,
    personalPlan: row.personalPlan?.toString() ?? null,
    accepted: row.accepted.toString(),
    reserved: row.reserved.toString(),
  }));
}

/** Принятые работы с длительностями — основание сдельной строки. */
export async function acceptedResults(
  db: DatabaseClient,
  assignmentIds: readonly string[],
  periodIds: readonly string[],
): Promise<AcceptedResult[]> {
  if (!assignmentIds.length) return [];
  const rows = await db.taskAcceptance.findMany({
    where: {
      assignmentId: among(assignmentIds),
      projectPeriodId: among(periodIds),
    },
    select: {
      id: true,
      assignmentId: true,
      projectPeriodId: true,
      scopeItemId: true,
      paymentTermId: true,
      acceptedAt: true,
      acceptedVolume: true,
      workUnitId: true,
      submission: {
        select: {
          items: {
            select: { position: true, durationSeconds: true },
            orderBy: { position: 'asc' },
          },
        },
      },
    },
    orderBy: [{ acceptedAt: 'asc' }, { id: 'asc' }],
  });
  return rows.flatMap(
    ({ assignmentId, projectPeriodId, acceptedAt, submission, ...row }) =>
      assignmentId && projectPeriodId
        ? [
            {
              id: row.id,
              assignmentId,
              periodId: projectPeriodId,
              scopeItemId: row.scopeItemId,
              paymentTermId: row.paymentTermId,
              acceptedOn: toBusinessDate(acceptedAt),
              workUnitId: row.workUnitId,
              volume: row.acceptedVolume.toString(),
              items: submission.items,
            },
          ]
        : [],
  );
}
