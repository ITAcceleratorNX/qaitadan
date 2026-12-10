import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

export interface AuditFilter {
  /** Несколько типов — события всех этих сущностей вместе. */
  readonly entityType: string | readonly string[];
  readonly entityId?: string;
  /** События любой из этих записей: журнал проекта собирает его периоды и назначения. */
  readonly entityIds?: readonly string[];
}

/** Чтение частями, новые события сверху (§11.8): пока читают, в начало могут добавиться новые. */
export interface AuditCursor {
  /** id последнего прочитанного события; без него — самые новые. */
  readonly after?: string;
  readonly limit: number;
}

/** Чтение audit_log. Кто какие события видит, решает access/audit-log. */
@Injectable()
export class AuditReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  async find(filter: AuditFilter, { after, limit }: AuditCursor) {
    // Одно лишнее событие показывает, есть ли продолжение
    const rows = await this.txHost.tx.auditLog.findMany({
      where: {
        entityType:
          typeof filter.entityType === 'string'
            ? filter.entityType
            : { in: [...filter.entityType] },
        entityId:
          filter.entityIds === undefined
            ? filter.entityId
            : { in: [...filter.entityIds] },
        id: after === undefined ? undefined : { lt: BigInt(after) },
      },
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    const items = rows
      .slice(0, limit)
      .map(({ id, ...entry }) => ({ id: id.toString(), ...entry }));
    const nextAfter = rows.length > limit ? items.at(-1)?.id : undefined;
    return { items, meta: { limit, nextAfter: nextAfter ?? null } };
  }
}
