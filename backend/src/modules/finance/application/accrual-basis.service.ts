import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { AccrualStore } from './accrual-store';

/**
 * Подтверждение основания проектной ставки (ТЗ финансов §5, ADR-29 D4): без него черновик
 * ставки нельзя утвердить, а месяц — подтвердить. Комментарий — основание в журнале.
 */
@Injectable()
export class AccrualBasisService {
  constructor(
    private readonly accruals: AccrualStore,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  @Transactional()
  async confirm(
    access: AccessContext,
    id: string,
    version: number,
    comment?: string | null,
  ) {
    await this.accruals.claim(id, version);
    const before = await this.accruals.findById(id);
    if (!before) throw new DomainError('NOT_FOUND');
    if (
      before.kind !== 'PROJECT_RATE' ||
      before.status !== 'DRAFT' ||
      before.basisConfirmedAt !== null
    )
      throw new DomainError('ACCRUAL_STATUS_INVALID');
    const after = await this.accruals.confirmBasis(
      id,
      access.userId,
      this.clock.now(),
    );
    await this.audit.recordChange({
      entityType: 'Accrual',
      entityId: id,
      before,
      after,
      reason: comment ?? undefined,
    });
    return after;
  }
}
