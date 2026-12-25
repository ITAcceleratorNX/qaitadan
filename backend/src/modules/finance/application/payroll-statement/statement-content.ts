import { Injectable } from '@nestjs/common';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { requestFingerprint } from '../../../../platform/idempotency';
import {
  buildStatement,
  type RegistryMismatch,
  registryMismatches,
  type StatementLine,
  statementTotals,
  type StatementTotals,
} from '../../domain/payroll-statement';
import { EmployeeHomes } from './employee-homes';
import { type StatementRun, StatementSources } from './statement-sources';

export type HashedLine = StatementLine & { readonly hash: string };
/** Содержание ведомости по действующему расчёту месяца. Ничего не записано. */
export interface StatementContent {
  readonly run: StatementRun;
  readonly lines: readonly HashedLine[];
  readonly hash: string;
  readonly totals: StatementTotals;
}

/**
 * Собирает ведомость из действующего расчёта. Одна сборка для кнопок «Сформировать» и
 * «Обновить», проверки актуальности и утверждения, поэтому они не могут разойтись (ADR-37 п. 8).
 */
@Injectable()
export class StatementContents {
  constructor(
    private readonly sources: StatementSources,
    private readonly homes: EmployeeHomes,
  ) {}

  /** null — месяц ещё не считали. */
  async build(
    directionId: string,
    month: BusinessDate,
  ): Promise<StatementContent | null> {
    const run = await this.sources.activeRun(directionId, month);
    if (!run) return null;
    const { lines, partners } = await this.sources.runLines(run.id);
    const shared = lines.filter(({ projectId }) => projectId === null);
    const [homes, settledElsewhere, fixed] = await Promise.all([
      this.homes.seenFrom(directionId, month, [
        ...new Set(shared.map(({ employeeId }) => employeeId)),
      ]),
      this.sources.settledElsewhere(
        directionId,
        shared.flatMap(({ accrualId }) => accrualId ?? []),
      ),
      this.sources.fixedAmounts(directionId, month),
    ]);
    const built = buildStatement({
      month,
      lines,
      partners,
      homes,
      settledElsewhere,
      fixed,
    });
    const hashed = built.map((line) => ({
      ...line,
      hash: requestFingerprint(line),
    }));
    return {
      run,
      lines: hashed,
      hash: requestFingerprint(hashed.map(({ key, hash }) => [key, hash])),
      totals: statementTotals(built),
    };
  }

  /** Строки выплаты, у которых сумма не совпадает с реестром начислений. */
  async mismatches(
    lines: readonly StatementLine[],
  ): Promise<RegistryMismatch[]> {
    const ids = lines.flatMap(({ accrualId }) => accrualId ?? []);
    return registryMismatches(lines, await this.sources.registry(ids));
  }
}
