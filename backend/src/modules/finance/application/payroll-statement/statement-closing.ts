import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../../platform/money/money';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { Clock } from '../../../../platform/time/clock';
import {
  type CarryoverPlan,
  carryoverPlan,
  moneyText,
} from '../../domain/payroll-statement';
import { PayrollRulesQuery } from '../payroll-rules-query';
import { PayrollChanges } from '../production-payroll/payroll-changes';
import { CarryoverStore } from './carryover-store';

export interface ClosedStatement {
  readonly id: string;
  readonly directionId: string;
  readonly month: BusinessDate;
  readonly revision: number;
}

/**
 * Закрытие месяца и перенос остатков (ТЗ 3.3 §4). Вызывается в транзакции решения: без записанных
 * переносов статус не изменится, а без статуса не будет и переносов.
 */
@Injectable()
export class StatementClosing {
  constructor(
    private readonly store: CarryoverStore,
    private readonly rules: PayrollRulesQuery,
    private readonly changes: PayrollChanges,
    private readonly clock: Clock,
  ) {}

  /** Один план для окна подтверждения и для самого закрытия. */
  async plan({
    id,
    directionId,
    month,
    revision,
  }: ClosedStatement): Promise<CarryoverPlan[]> {
    const lines = await this.store.futureLines({ statementId: id, revision });
    if (!lines.length) return [];
    const [recorded, targets, { rules }] = await Promise.all([
      this.store.recorded(lines.map(({ key }) => key)),
      this.store.targets(directionId, lines),
      this.rules.forMonth(directionId, month),
    ]);
    return lines.map((line) =>
      carryoverPlan(
        line,
        rules.percentCarryover,
        recorded.get(line.key),
        targets.get(line.key),
      ),
    );
  }

  /** Записывает переносы и возвращает итог для истории. */
  async close(statement: ClosedStatement): Promise<string> {
    const { id, directionId, revision } = statement;
    const version = { statementId: id, revision };
    if (await this.store.unsettled(version))
      throw new DomainError('PAYROLL_STATEMENT_BLOCKED', {
        blockers: ['TOTALS_MISMATCH'],
      });
    const plans = await this.plan(statement);
    const mismatches = plans.filter(({ state }) => state === 'MISMATCH');
    if (mismatches.length)
      throw new DomainError('PAYROLL_CARRYOVER_TARGET_LOCKED', {
        months: [...new Set(mismatches.map((plan) => plan.targetMonth))],
        count: mismatches.length,
      });
    const added = plans.filter(({ state }) => state !== 'RECORDED');
    if (!added.length) return 'Новых остатков нет';
    await this.store.add(
      { ...version, month: statement.month },
      added,
      this.clock.now(),
    );
    // Открытые целевые месяцы сверятся с закреплёнными суммами
    await this.changes.everywhere({
      source: 'CARRYOVER',
      sourceId: id,
      directionId,
    });
    const total = added.reduce(
      (sum, { amount }) => sum.plus(amount),
      new MoneyDecimal(0),
    );
    return `Перенесено частей — ${String(added.length)}, сумма — ${moneyText(total)}`;
  }
}
