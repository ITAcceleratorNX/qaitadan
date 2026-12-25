import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { type PageRequest, toPage } from '../../../../platform/http/page';
import {
  addMonths,
  type BusinessDate,
  utcToBusinessDate,
} from '../../../../platform/time/business-date';
import { CorrectionStore } from './correction-store';
import { accessibleStatement } from './statement-access';
import { StatementDiscrepancies } from './statement-discrepancies';
import { StatementRegistry } from './statement-registry';

/** Список расхождений и то, чем каждое можно закрыть (ТЗ 3.3 §4). */
@Injectable()
export class StatementDiscrepanciesQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly discrepancies: StatementDiscrepancies,
    private readonly store: CorrectionStore,
    private readonly registry: StatementRegistry,
  ) {}

  async list(access: AccessContext, id: string, page: PageRequest) {
    const row = await accessibleStatement(
      this.txHost.tx,
      access,
      P.ACCRUAL_BASIS_READ,
      id,
    );
    const month = utcToBusinessDate(row.month);
    const found = await this.discrepancies.of({ ...row, month });
    const start = (page.page - 1) * page.limit;
    const shown = found.slice(start, start + page.limit);
    const canAdjust = access.allows(P.ACCRUAL_ADJUST, row.directionId, {});
    const [{ recipients, projects }, candidates, locked] = await Promise.all([
      this.registry.names({
        employees: shown.map(({ employeeId }) => employeeId),
        projects: shown.flatMap(({ projectId }) => projectId ?? []),
      }),
      canAdjust ? this.store.candidates(shown) : new Map<string, never[]>(),
      this.store.lockedMonths(row.directionId, month),
    ]);
    return toPage(
      shown.flatMap((item) => {
        const recipient = recipients.get(item.employeeId);
        if (!recipient) return [];
        return [
          {
            key: item.key,
            kind: item.kind,
            reason: item.reason,
            workMonth: item.workMonth,
            recipient,
            project: projects.get(item.projectId ?? '') ?? null,
            approved: item.approved,
            calculated: item.calculated,
            corrected: item.corrected,
            difference: item.difference,
            gaps: item.gaps,
            canCorrect: canAdjust && item.difference !== null,
            correctionMonth: firstOpen(item.workMonth, locked),
            candidates: candidates.get(item.key) ?? [],
          },
        ];
      }),
      found.length,
      page,
    );
  }
}

/** Ближайший месяц, где поправку ещё можно провести. */
function firstOpen(
  after: BusinessDate,
  locked: ReadonlySet<BusinessDate>,
): BusinessDate {
  let month = addMonths(after, 1);
  while (locked.has(month)) month = addMonths(month, 1);
  return month;
}
