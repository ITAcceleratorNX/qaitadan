import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';

export interface ComplexityLevelFields {
  readonly name?: string;
  readonly criteria?: string | null;
  /** Число строкой, чтобы не терять точность. */
  readonly coefficient?: string | null;
}

const SELECT = {
  id: true,
  directionId: true,
  level: true,
  name: true,
  criteria: true,
  coefficient: true,
} as const;

/** Шкала сложности направления: пять уровней, их можно только изменить. */
@Injectable()
export class ComplexityLevelsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findByDirection(directionId: string) {
    const items = await this.txHost.tx.projectComplexityLevel.findMany({
      where: { directionId },
      select: SELECT,
      orderBy: { level: 'asc' },
    });
    // Уровни создаются вместе с направлением: если их нет, нет и направления
    if (items.length === 0) throw new DomainError('NOT_FOUND');
    return { items: items.map(toView) };
  }

  update(id: string, { name, criteria, coefficient }: ComplexityLevelFields) {
    return this.txHost.withTransaction(async () => {
      const levels = this.txHost.tx.projectComplexityLevel;
      const before = await levels.findUnique({
        where: { id },
        select: SELECT,
      });
      if (!before) throw new DomainError('NOT_FOUND');

      const after = await levels.update({
        where: { id },
        data: { name, criteria, coefficient },
        select: SELECT,
      });
      await this.audit.recordChange({
        entityType: 'ProjectComplexityLevel',
        entityId: id,
        before: toView(before),
        after: toView(after),
      });
      return toView(after);
    });
  }
}

function toView<T extends { coefficient: { toString(): string } | null }>(
  level: T,
) {
  return { ...level, coefficient: level.coefficient?.toString() ?? null };
}
