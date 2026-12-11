import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import type { AccessContext } from '../../../access/policy';
import { FinanceQuery, type AccrualSummaryFilter } from './finance-query';

/**
 * Публичное чтение финансов для других модулей (аналитика Dev 2): агрегаты начислений
 * в области пользователя, без строк и оснований (ADR-29 D7, план §5).
 */
@Injectable()
export class FinanceFacade {
  constructor(private readonly query: FinanceQuery) {}

  @Transactional()
  summary(access: AccessContext, filter: AccrualSummaryFilter) {
    return this.query.accrualSummary(access, filter);
  }
}
