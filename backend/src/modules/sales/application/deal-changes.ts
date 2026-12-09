import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditReader } from '../../../platform/audit/audit-reader';
import { DealRepository } from './deal.repository';

/** Поля карточки, изменения которых видит пользователь (ТЗ: только чтение). */
export const DEAL_CHANGE_FIELDS = [
  'title',
  'stage',
  'status',
  'responsibleUserId',
  'directionId',
  'amount',
  'contactId',
  'expectedCloseOn',
  'lostReasonId',
  'lostComment',
] as const;
type Field = (typeof DEAL_CHANGE_FIELDS)[number];

export interface DealFieldChange {
  readonly field: Field;
  readonly from: string | null;
  readonly to: string | null;
  /** Имена вместо id сотрудников; направления и причины подписывает справочник. */
  readonly fromLabel?: string | null;
  readonly toLabel?: string | null;
}

/** Полная история изменений сделки из audit_log, новые первыми. */
@Injectable()
export class DealChanges {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly deals: DealRepository,
    private readonly audit: AuditReader,
  ) {}
  async list(access: AccessContext, dealId: string, after?: string) {
    await this.deals.get(access, dealId, P.DEAL_READ);
    const page = await this.audit.find(
      { entityType: 'Deal', entityId: dealId },
      { after, limit: 50 },
    );
    const entries = page.items.map((entry) => ({
      entry,
      changes: fieldChanges(entry.changes),
    }));
    const names = await this.userNames(entries);
    const items = entries
      .filter(({ changes }) => changes.length > 0)
      .map(({ entry, changes }) => ({
        id: entry.id,
        action: entry.action,
        occurredAt: entry.occurredAt,
        actorUserId: entry.actorUserId,
        actorName: entry.actorUserId
          ? (names.get(entry.actorUserId) ?? null)
          : null,
        changes: changes.map((change) =>
          change.field === 'responsibleUserId'
            ? {
                ...change,
                fromLabel: change.from && (names.get(change.from) ?? null),
                toLabel: change.to && (names.get(change.to) ?? null),
              }
            : change,
        ),
      }));
    return { items, nextCursor: page.meta.nextAfter };
  }
  private async userNames(
    entries: readonly {
      entry: { actorUserId: string | null };
      changes: DealFieldChange[];
    }[],
  ) {
    const ids = new Set<string>();
    for (const { entry, changes } of entries) {
      if (entry.actorUserId) ids.add(entry.actorUserId);
      for (const change of changes) {
        if (change.field !== 'responsibleUserId') continue;
        if (change.from) ids.add(change.from);
        if (change.to) ids.add(change.to);
      }
    }
    const users = await this.txHost.tx.user.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, fullName: true },
    });
    return new Map(users.map((user) => [user.id, user.fullName]));
  }
}
function fieldChanges(raw: unknown): DealFieldChange[] {
  if (!raw || typeof raw !== 'object') return [];
  const diff = raw as Record<string, { from?: unknown; to?: unknown }>;
  return DEAL_CHANGE_FIELDS.filter((field) => field in diff).map((field) => ({
    field,
    from: text(diff[field]?.from),
    to: text(diff[field]?.to),
  }));
}
function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}
