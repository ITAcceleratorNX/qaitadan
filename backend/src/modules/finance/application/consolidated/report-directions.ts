import { Injectable, Logger } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
} from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import type { ReportDirection } from '../../domain/consolidated-report';

/** Оба направления читаются на одном снимке базы: части одной версии всегда сходятся. */
export const REPORT_SNAPSHOT = {
  isolationLevel: 'RepeatableRead',
  timeout: 60_000,
  maxWait: 10_000,
} as const;

/** Право на данные направления: у ведомости AdWave строки сотрудников и есть основания. */
export type ReportRight = (direction: ReportDirection) => Permission;
export const economicsRight: ReportRight = () => P.PROJECT_FINANCE_READ;
export const accrualsRight: ReportRight = ({ kind }) =>
  kind === 'ADWAVE' ? P.ACCRUAL_BASIS_READ : P.ACCRUAL_READ;

/** Направления сводного отчёта и чтение каждого из них отдельно (ТЗ 4.1 §2, §7). */
@Injectable()
export class ReportDirections {
  private readonly logger = new Logger(ReportDirections.name);

  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /**
   * Направления, которые читатель видит целиком. Закрытое направление в ответ не попадает
   * никак: ни строкой, ни количеством, ни причиной.
   */
  async readable(
    access: AccessContext,
    right: ReportRight,
    requested?: string,
  ): Promise<ReportDirection[]> {
    const rows = await this.txHost.tx.direction.findMany({
      where: { isActive: true, ...(requested ? { id: requested } : {}) },
      select: { id: true, name: true, adwavePay: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
    const directions = rows
      .map(({ id, name, adwavePay }): ReportDirection => ({
        id,
        name,
        kind: adwavePay ? 'ADWAVE' : 'PRODUCTION',
      }))
      .filter(
        (d) =>
          access.allows(P.ANALYTICS_READ, d.id, {}) &&
          access.allows(right(d), d.id, {}),
      );
    if (directions.length === 0) throw new DomainError('FORBIDDEN');
    return directions;
  }

  /**
   * Сбой одного источника не прячет второй: точка сохранения возвращает транзакцию к рабочему
   * состоянию. Отказ в доступе и ошибка запроса — не сбой, они доходят до читателя.
   */
  async attempt<T>(
    direction: ReportDirection,
    read: () => Promise<T>,
  ): Promise<T | null> {
    const { tx } = this.txHost;
    await tx.$executeRaw`SAVEPOINT report_source`;
    try {
      const result = await read();
      await tx.$executeRaw`RELEASE SAVEPOINT report_source`;
      return result;
    } catch (error) {
      if (error instanceof DomainError) throw error;
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT report_source`;
      // Без текста ошибки базы: в нём бывают значения строк
      this.logger.error({
        msg: 'report source failed',
        directionId: direction.id,
        error: error instanceof Error ? error.name : 'unknown',
      });
      return null;
    }
  }
}

/** Выгрузка — отдельное право в каждом направлении файла. */
export const canExportAll = (
  access: AccessContext,
  directions: readonly ReportDirection[],
) => directions.every((d) => access.allows(P.ACCRUAL_EXPORT, d.id, {}));
