import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import type { DatabaseClient } from '../../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../../platform/time/business-date';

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

@Injectable()
export class PayrollRunsQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /** Чужая и несуществующая версия отвечают одинаково: по ID нельзя узнать о чужом расчёте. */
  async run(access: AccessContext, id: string) {
    const run = await this.txHost.tx.payrollRun.findUnique({
      where: { id },
      include: INCLUDE,
    });
    if (!run || !access.allows(P.ACCRUAL_BASIS_READ, run.directionId, {}))
      throw new DomainError('NOT_FOUND');
    return presentRun(run);
  }
}
