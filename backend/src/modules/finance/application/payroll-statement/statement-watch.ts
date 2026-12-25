import { Injectable } from '@nestjs/common';
import {
  outdatedReason,
  statementChanges,
} from '../../domain/payroll-statement';
import { StatementContents } from './statement-content';
import { StatementDecisions } from './statement-decisions';
import { StatementRegistry } from './statement-registry';
import { StatementStore } from './statement-store';

/**
 * Ведомость на проверке, содержание которой изменилось, сама возвращается в черновик (ТЗ 3.3 §3):
 * иначе утвердили бы не то, что проверили. Новую версию собирает человек и видит разницу.
 */
@Injectable()
export class StatementWatch {
  constructor(
    private readonly store: StatementStore,
    private readonly contents: StatementContents,
    private readonly registry: StatementRegistry,
    private readonly decisions: StatementDecisions,
  ) {}

  /** Вызывается в транзакции расчёта, под блокировкой направления. */
  async returnOutdated(directionId: string, actorId: string): Promise<void> {
    for (const statement of await this.store.lockOnReview(directionId)) {
      const { id, month, revision, contentHash } = statement;
      const content = await this.contents.build(directionId, month);
      if (!content || content.hash === contentHash) continue;
      const checked = await this.registry.compared({
        statementId: id,
        revision,
      });
      await this.decisions.record(statement, {
        action: 'OUTDATED',
        to: 'DRAFT',
        reason: outdatedReason(statementChanges(checked, content.lines)),
        actorId,
      });
    }
  }
}
