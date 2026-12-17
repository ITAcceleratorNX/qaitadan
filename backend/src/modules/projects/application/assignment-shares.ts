import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  addDays,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { assertShareFits, type ShareSlice } from '../domain/share-allocation';

/**
 * Доли участия и границы периода (ТЗ 2.1 §5). Вызывается под блокировкой проекта, поэтому
 * параллельные назначения одной роли проверяются по очереди.
 */
@Injectable()
export class AssignmentShares {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /** Сумма долей роли на каждый день интервала не превышает 100 %. */
  async assertFits(
    projectId: string,
    projectRoleId: string,
    candidate: ShareSlice,
    exclude: readonly string[] = [],
  ) {
    assertShareFits(
      await this.slices(projectId, projectRoleId, exclude),
      candidate,
    );
  }

  /**
   * Даты участия лежат внутри периодов проекта: начало — в одном из периодов, окончание —
   * не позже последнего. Проект без периодов не проверяется: сроков ещё нет.
   */
  async assertInsidePeriods(
    projectId: string,
    from: string,
    to: string | null,
  ) {
    const periods = await this.txHost.tx.projectPeriod.findMany({
      where: { projectId },
      select: { startsOn: true, endsOn: true },
      orderBy: { seqNo: 'asc' },
    });
    if (!periods.length) return;
    const days = periods.map((p) => ({
      start: utcToBusinessDate(p.startsOn),
      end: utcToBusinessDate(p.endsOn),
    }));
    const inside = days.some((p) => p.start <= from && from <= p.end);
    const lastEnd = days.reduce((max, p) => (p.end > max ? p.end : max), '');
    if (!inside || (to !== null && addDays(to, -1) > lastEnd))
      throw new DomainError('ASSIGNMENT_OUTSIDE_PERIOD', {
        field: 'validFrom',
      });
  }

  private async slices(
    projectId: string,
    projectRoleId: string,
    exclude: readonly string[],
  ): Promise<ShareSlice[]> {
    const rows = await this.txHost.tx.projectAssignment.findMany({
      where: {
        projectId,
        projectRoleId,
        stage: 'CONFIRMED',
        id: { notIn: [...exclude] },
      },
      select: { validFrom: true, validTo: true, sharePercent: true },
    });
    return rows
      .filter((r) => !r.validTo || r.validTo > r.validFrom)
      .map((r) => ({
        from: utcToBusinessDate(r.validFrom),
        to: r.validTo && utcToBusinessDate(r.validTo),
        share: r.sharePercent.toFixed(),
      }));
  }
}
