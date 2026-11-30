import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AuditAction } from '@prisma/client';
import { RequestContext } from '../context/request-context';
import type { AuditChanges } from './audit-diff';

export interface AuditEntry {
  readonly action: AuditAction;
  /** Имя сущности из глоссария: User, Service, Deal... */
  readonly entityType: string;
  readonly entityId: string;
  readonly changes?: AuditChanges;
  /** Основание: обязательно для команд на сервере, у них нет автора. */
  readonly reason?: string;
}

/**
 * Запись в audit_log (§5.6). Идёт через текущую транзакцию use case-а (@Transactional):
 * если изменение откатится, запись о нём тоже не появится. Автор и requestId берутся
 * из контекста запроса; вне запроса (CLI, фоновые задачи) они пустые.
 */
@Injectable()
export class AuditWriter {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly context: RequestContext,
  ) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.txHost.tx.auditLog.create({
      data: {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        changes: entry.changes,
        reason: entry.reason,
        actorUserId: this.context.actorUserId,
        requestId: this.context.requestId,
        ip: this.context.client.ip,
      },
    });
  }
}
