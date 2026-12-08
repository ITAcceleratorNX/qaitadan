import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { assertNoteAllowed, type DealNoteKind } from '../domain/deal-policy';
import { DealRepository } from './deal.repository';

export interface DealNoteInput {
  readonly kind: DealNoteKind;
  readonly text: string;
}

/** Журнал потребностей и коммуникаций сделки: записи только добавляются. */
@Injectable()
export class DealNotesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly deals: DealRepository,
    private readonly audit: AuditWriter,
  ) {}
  async list(access: AccessContext, dealId: string, page: PageRequest) {
    await this.deals.get(access, dealId, P.DEAL_READ);
    const db = this.txHost.tx;
    const [rows, total] = await Promise.all([
      db.dealNote.findMany({
        where: { dealId },
        include: { createdBy: { select: { fullName: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageWindow(page),
      }),
      db.dealNote.count({ where: { dealId } }),
    ]);
    return toPage(rows.map(toNote), total, page);
  }
  add(access: AccessContext, dealId: string, input: DealNoteInput) {
    return this.txHost.withTransaction(async () => {
      const { id } = await this.deals.get(access, dealId, P.DEAL_WRITE);
      // FOR SHARE: запись не обгонит закрытие или смену этапа, но версию
      // карточки не меняет — заметка коллеги не ломает чужую правку.
      await this.txHost.tx
        .$queryRaw`SELECT id FROM deals WHERE id = ${id}::uuid FOR SHARE`;
      const deal = await this.deals.get(access, dealId, P.DEAL_WRITE);
      assertNoteAllowed(deal, input.kind);
      const row = await this.txHost.tx.dealNote.create({
        data: {
          dealId,
          kind: input.kind,
          stage: deal.stage,
          text: input.text,
          createdById: access.userId,
        },
        include: { createdBy: { select: { fullName: true } } },
      });
      // Текст может содержать личные данные клиента — в журнал попадает только факт записи.
      await this.audit.recordChange({
        entityType: 'DealNote',
        entityId: row.id,
        before: null,
        after: { dealId, kind: row.kind, stage: row.stage },
      });
      return toNote(row);
    });
  }
}
function toNote({
  createdBy,
  ...row
}: {
  createdBy: { fullName: string };
  id: string;
  dealId: string;
  kind: DealNoteKind;
  stage: string;
  text: string;
  createdById: string;
  createdAt: Date;
}) {
  return { ...row, createdByName: createdBy.fullName };
}
