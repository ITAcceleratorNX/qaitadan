import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import {
  businessDateToUtc,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { AdwavePayrollChanges } from './adwave-payroll-changes';
import { AdwavePayrollService } from './adwave-payroll.service';

export const REFRESH_STATES = [
  'NOT_CALCULATED',
  'CURRENT',
  'UPDATING',
  'STALE',
  'FAILED',
  'LOCKED',
] as const;
export type RefreshState = (typeof REFRESH_STATES)[number];

export interface FreshnessSource {
  readonly hasRun: boolean;
  readonly stale: boolean;
  readonly locked: boolean;
  readonly jobState: string | null;
}

/** Состояние месяца AdWave и Production: защищённый результат, ход обновления или сбой. */
export function freshnessOf(source: FreshnessSource): RefreshState {
  if (!source.hasRun) return 'NOT_CALCULATED';
  if (source.locked) return 'LOCKED';
  if (source.jobState === 'FAILED') return 'FAILED';
  if (source.jobState === 'PENDING') return 'UPDATING';
  return source.stale ? 'STALE' : 'CURRENT';
}

/** Состояние обновления месяца (ТЗ 2.5 §7): операция — пара «направление и месяц». */
@Injectable()
export class AdwavePayrollRefreshQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly payroll: AdwavePayrollService,
    private readonly changes: AdwavePayrollChanges,
  ) {}

  async status(access: AccessContext, month: BusinessDate, requested?: string) {
    // Читателю своих начислений — только состояние: ни чужих строк, ни причин
    const directionId = await this.payroll.readable(access, requested);
    const db = this.txHost.tx;
    const first = firstDayOfMonth(month);
    const at = businessDateToUtc(first);
    const [run, job, locked, statement] = await Promise.all([
      db.adwavePayrollRun.findFirst({
        where: { directionId, month: at, status: { not: 'SUPERSEDED' } },
        select: { id: true, version: true, staleAt: true, createdAt: true },
      }),
      db.adwavePayrollRefresh.findUnique({
        where: { directionId_month: { directionId, month: at } },
        include: {
          changes: {
            orderBy: { revision: 'desc' },
            take: 20,
            include: {
              project: { select: { name: true } },
              actor: { select: { fullName: true } },
            },
          },
        },
      }),
      this.changes.lockedMonths(directionId),
      db.adwavePayrollStatement.findUnique({
        where: { directionId_month: { directionId, month: at } },
        select: { id: true, revision: true, status: true },
      }),
    ]);
    const full = access.allows(P.ACCRUAL_BASIS_READ, directionId, {});
    const problemRows =
      full && run
        ? await db.adwavePayrollEmployee.count({
            where: { runId: run.id, complete: false },
          })
        : null;
    return {
      directionId,
      month: first,
      state: freshnessOf({
        hasRun: run !== null,
        stale: run?.staleAt != null,
        locked: locked.has(first),
        jobState: job?.state ?? null,
      }),
      runId: run?.id ?? null,
      runVersion: run?.version ?? null,
      statementId: full ? (statement?.id ?? null) : null,
      statementRevision: full ? (statement?.revision ?? null) : null,
      requestedRevision: job?.requestedRevision ?? 0,
      processedRevision: job?.processedRevision ?? 0,
      requestedAt: job?.requestedAt.toISOString() ?? null,
      lastSuccessAt:
        (job?.succeededAt ?? run?.createdAt)?.toISOString() ?? null,
      attempts: job?.attempts ?? 0,
      errorCode: full ? (job?.errorCode ?? null) : null,
      affectedEmployees: full ? (job?.affectedEmployees ?? null) : null,
      problemRows,
      canRetry: access.allows(P.ACCRUAL_CALCULATE, directionId, {}),
      changes: full
        ? (job?.changes ?? []).map((c) => ({
            revision: c.revision,
            sourceType: c.sourceType,
            sourceId: c.sourceId,
            projectId: c.projectId,
            projectName: c.project?.name ?? null,
            versionBefore: c.versionBefore,
            versionAfter: c.versionAfter,
            actorName: c.actor?.fullName ?? null,
            createdAt: c.createdAt.toISOString(),
            runId: c.runId,
          }))
        : [],
    };
  }
}
