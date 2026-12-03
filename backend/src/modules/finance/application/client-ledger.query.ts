import type { Page, PageRequest } from '../../../platform/http/page';
import type { AccessContext } from '../../../access/policy';
export interface LedgerFilter extends PageRequest {
  readonly projectId?: string;
}
export interface LedgerAmount {
  readonly id: string;
  readonly projectId: string;
  readonly amount: string;
  readonly currency: string;
}
export interface InvoiceView extends LedgerAmount {
  readonly periodId: string | null;
  readonly number: string;
  readonly status: string;
  readonly issuedAt: string | null;
  readonly dueDate: string | null;
}
export interface PaymentView extends LedgerAmount {
  readonly periodId: string | null;
  readonly invoiceId: string | null;
  readonly paidAt: string;
  readonly method: string | null;
}
export interface ScheduleView extends LedgerAmount {
  readonly dueDate: string;
  readonly isPaid: boolean;
  readonly paidAt: Date | null;
}
export abstract class ClientLedgerQuery {
  abstract invoices(
    access: AccessContext,
    filter: LedgerFilter,
  ): Promise<Page<InvoiceView>>;
  abstract payments(
    access: AccessContext,
    filter: LedgerFilter,
  ): Promise<Page<PaymentView>>;
  abstract schedule(
    access: AccessContext,
    filter: LedgerFilter,
  ): Promise<Page<ScheduleView>>;
}
