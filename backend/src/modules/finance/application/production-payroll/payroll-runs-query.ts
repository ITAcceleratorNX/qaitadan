import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
} from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../../platform/http/page';
import type { DatabaseClient } from '../../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../../platform/time/business-date';
import { payrollDirection } from '../payroll-rules-query';

const INCLUDE = { actor: { select: { fullName: true } } } as const;

/** Действующая версия месяца; null — месяц ещё не считали. */
export const activeRun = (
  db: DatabaseClient,
  directionId: string,
  month: BusinessDate,
) =>
  db.payrollRun.findFirst({
    where: { directionId, month: businessDateToUtc(month), status: 'ACTIVE' },
    include: INCLUDE,
  });
type RunRow = NonNullable<Awaited<ReturnType<typeof activeRun>>>;

/** Версия расчёта без строк: состояние, время и счётчики. */
export function presentRun(run: RunRow) {
  return {
    id: run.id,
    directionId: run.directionId,
    month: utcToBusinessDate(run.month),
    versionNo: run.versionNo,
    status: run.status,
    trigger: run.trigger,
    formulaVersion: run.formulaVersion,
    rulesVersionId: run.rulesVersionId,
    recipientCount: run.recipientCount,
    issueCount: run.issueCount,
    awaitingCount: run.awaitingCount,
    actorName: run.actor.fullName,
    createdAt: run.createdAt.toISOString(),
    refreshedAt: run.refreshedAt.toISOString(),
    supersededAt: run.supersededAt?.toISOString() ?? null,
  };
}

/** Чужая и несуществующая версия отвечают одинаково: по ID нельзя узнать о чужом расчёте. */
export async function accessibleRun(
  db: DatabaseClient,
  access: AccessContext,
  permission: Permission,
  id: string,
): Promise<RunRow> {
  const run = await db.payrollRun.findUnique({
    where: { id },
    include: INCLUDE,
  });
  if (!run || !access.allows(permission, run.directionId, {}))
    throw new DomainError('NOT_FOUND');
  return run;
}

export interface PayrollRunsFilter extends PageRequest {
  readonly directionId: string;
  readonly month: BusinessDate;
}

/** Версии расчёта: действующая и история месяца. */
@Injectable()
export class PayrollRunsQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  async run(access: AccessContext, id: string) {
    return presentRun(
      await accessibleRun(this.txHost.tx, access, P.ACCRUAL_READ, id),
    );
  }

  async list(
    access: AccessContext,
    { directionId, month, ...page }: PayrollRunsFilter,
  ) {
    const db = this.txHost.tx;
    await payrollDirection(db, access, P.ACCRUAL_READ, directionId);
    const where = { directionId, month: businessDateToUtc(month) };
    const [rows, total] = await Promise.all([
      db.payrollRun.findMany({
        where,
        include: INCLUDE,
        orderBy: { versionNo: 'desc' },
        ...pageWindow(page),
      }),
      db.payrollRun.count({ where }),
    ]);
    return toPage(rows.map(presentRun), total, page);
  }
}
