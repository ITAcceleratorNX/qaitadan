import { Injectable } from '@nestjs/common';
import {
  type Discrepancy,
  isLocked,
  statementDiscrepancies,
  type StatementStatus,
} from '../../domain/payroll-statement';
import { CarryoverStore } from './carryover-store';
import { CorrectionStore } from './correction-store';
import { type ClosedStatement, StatementClosing } from './statement-closing';
import { StatementContents } from './statement-content';

export interface CheckedStatement extends ClosedStatement {
  readonly status: StatementStatus;
}

/**
 * Расхождения утверждённой ведомости с данными, которые изменились позже (ADR-37 п. 9). Считаются
 * при чтении: ни ведомость, ни её выгрузка не меняются.
 */
@Injectable()
export class StatementDiscrepancies {
  constructor(
    private readonly contents: StatementContents,
    private readonly closing: StatementClosing,
    private readonly carryovers: CarryoverStore,
    private readonly store: CorrectionStore,
  ) {}

  /** До утверждения расхождений нет: ведомость просто обновляют. */
  async of(statement: CheckedStatement): Promise<Discrepancy[]> {
    const { id, directionId, month, revision, status } = statement;
    if (!isLocked(status)) return [];
    const [content, approved, carryovers, corrected] = await Promise.all([
      this.contents.build(directionId, month),
      this.store.approvedLines({ statementId: id, revision }),
      this.closing.plan(statement),
      this.store.corrected(id),
    ]);
    if (!content) return [];
    const [divergences, received] = await Promise.all([
      this.store.divergences(content.run.id),
      this.carryovers.recorded(
        approved
          .filter(({ section }) => section === 'INCOMING')
          .map(({ key }) => key),
      ),
    ]);
    return statementDiscrepancies({
      statementId: id,
      month,
      approved,
      current: content.lines.map((line) => ({
        ...line,
        ...(divergences.get(line.key) ?? {
          diverges: false,
          calculatedAmount: null,
        }),
      })),
      carryovers,
      received: new Set(received.keys()),
      corrected,
    });
  }
}
