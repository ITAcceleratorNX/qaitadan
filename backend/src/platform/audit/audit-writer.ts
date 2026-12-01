import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction } from '@prisma/client';
import { RequestContext } from '../context/request-context';
import { type AuditChanges, diffChanges } from './audit-diff';

const ERASED = JSON.stringify({ from: '[ERASED]', to: '[ERASED]' });

export interface AuditEntry {
  readonly action: AuditAction;
  /** Имя сущности из глоссария: User, Service, Deal... */
  readonly entityType: string;
  readonly entityId: string;
  readonly changes?: AuditChanges;
  /** Основание: обязательно для команд на сервере, у них нет автора. */
  readonly reason?: string;
}

interface EntityChange extends Pick<
  AuditEntry,
  'entityType' | 'entityId' | 'reason'
> {
  /** null — запись создана. */
  readonly before: object | null;
  readonly after: object;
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

  /** Создание или изменение: пишет только отличия, а если их нет — ничего не пишет. */
  async recordChange({
    before,
    after,
    ...entity
  }: EntityChange): Promise<void> {
    const changes = diffChanges(before && { ...before }, { ...after });
    if (Object.keys(changes).length === 0) return;
    await this.record({
      ...entity,
      action: before ? AuditAction.UPDATE : AuditAction.CREATE,
      changes,
    });
  }

  /**
   * Обезличивание (§12.4): стирает значения полей в истории записи. Сами события остаются:
   * видно, кто, когда и какое поле менял.
   */
  async eraseFields(
    entityType: string,
    entityId: string,
    fields: readonly string[],
  ): Promise<void> {
    await this.txHost.tx.$executeRaw`
      UPDATE "audit_log"
      SET "changes" = (
        SELECT jsonb_object_agg(
          key, CASE WHEN key = ANY(${fields}::text[]) THEN ${ERASED}::jsonb ELSE value END
        )
        FROM jsonb_each("changes")
      )
      WHERE "entity_type" = ${entityType}
        AND "entity_id" = ${entityId}
        AND "changes" ?| ${fields}::text[]`;
  }

  /** Стирает поле в истории других записей, если в нём указано это значение. */
  async eraseReferences(
    entityType: string,
    field: string,
    value: string,
  ): Promise<void> {
    await this.txHost.tx.$executeRaw`
      UPDATE "audit_log"
      SET "changes" = jsonb_set("changes", ARRAY[${field}::text], ${ERASED}::jsonb)
      WHERE "entity_type" = ${entityType}
        AND ${value} IN (
          "changes" -> ${field}::text ->> 'from',
          "changes" -> ${field}::text ->> 'to'
        )`;
  }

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
