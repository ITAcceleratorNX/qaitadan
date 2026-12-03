import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import { pageWindow, toPage } from '../../../platform/http/page';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import {
  ClientLedgerQuery,
  type LedgerFilter,
} from '../application/client-ledger.query';
const whereFor = (access: AccessContext, filter: LedgerFilter) => ({
  AND: [
    scopeWhere(access, P.INVOICE_READ, {
      direction: (ids) => ({ project: { directionId: { in: ids } } }),
      scopes: {},
    }),
    { projectId: filter.projectId },
  ],
});
/** Учётная ссылка проекта не добавляет название, клиента, договор или маржу. */
@Injectable()
export class PrismaClientLedgerQuery extends ClientLedgerQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  async invoices(access: AccessContext, filter: LedgerFilter) {
    const where = whereFor(access, filter);
    const [rows, total] = await Promise.all([
      this.txHost.tx.invoice.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      this.txHost.tx.invoice.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        projectId: row.projectId,
        periodId: row.periodId,
        number: row.number,
        status: row.status,
        amount: row.amount.toFixed(2),
        currency: row.currency,
        issuedAt: row.issuedAt ? utcToBusinessDate(row.issuedAt) : null,
        dueDate: row.dueDate ? utcToBusinessDate(row.dueDate) : null,
      })),
      total,
      filter,
    );
  }
  async payments(access: AccessContext, filter: LedgerFilter) {
    const where = whereFor(access, filter);
    const [rows, total] = await Promise.all([
      this.txHost.tx.payment.findMany({
        where,
        orderBy: [{ paidAt: 'desc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      this.txHost.tx.payment.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        projectId: row.projectId,
        periodId: row.periodId,
        invoiceId: row.invoiceId,
        amount: row.amount.toFixed(2),
        currency: row.currency,
        paidAt: utcToBusinessDate(row.paidAt),
        method: row.method,
      })),
      total,
      filter,
    );
  }
  async schedule(access: AccessContext, filter: LedgerFilter) {
    const where = whereFor(access, filter);
    const [rows, total] = await Promise.all([
      this.txHost.tx.paymentScheduleItem.findMany({
        where,
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      this.txHost.tx.paymentScheduleItem.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        projectId: row.projectId,
        amount: row.amount.toFixed(2),
        currency: row.currency,
        dueDate: utcToBusinessDate(row.dueDate),
        isPaid: row.isPaid,
        paidAt: row.paidAt,
      })),
      total,
      filter,
    );
  }
}
