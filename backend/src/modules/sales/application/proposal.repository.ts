import type { AccessContext, Permission } from '../../../access/policy';
import type { Page, PageRequest } from '../../../platform/http/page';
import type { ProposalStatus } from '../domain/proposal';
import type { DealRecord, ProposalFields, ProposalRecord } from './sales.types';

export interface ProposalSnapshot extends ProposalFields {
  readonly sourceCalculationId?: string | null;
  readonly fxRate: string | null;
  readonly totalAmount: string;
  readonly items:
    | ProposalRecord['items']
    | readonly (ProposalFields['items'][number] & {
        readonly lineNo: number;
        readonly totalPrice: string;
      })[];
}
export abstract class ProposalRepository {
  abstract confirm(
    id: string,
    actorId: string,
    fields: { confirmedOn: string; comment: string },
  ): Promise<void>;
  abstract get(
    access: AccessContext,
    id: string,
    permission?: Permission,
  ): Promise<ProposalRecord>;
  abstract list(
    dealId: string,
    page: PageRequest,
  ): Promise<Page<ProposalRecord>>;
  abstract claim(id: string, version: number): Promise<void>;
  abstract create(
    dealId: string,
    actorId: string,
    fields: ProposalSnapshot,
  ): Promise<ProposalRecord>;
  abstract update(
    id: string,
    actorId: string,
    fields: ProposalSnapshot,
  ): Promise<ProposalRecord>;
  abstract setStatus(
    id: string,
    actorId: string,
    status: ProposalStatus,
    at: Date,
  ): Promise<ProposalRecord>;
  abstract supersede(id: string): Promise<void>;
  abstract assertLinks(
    fields: ProposalFields,
    deal: DealRecord,
    before?: ProposalRecord,
  ): Promise<void>;
  abstract exchangeRate(
    currency: string,
    on: string | null | undefined,
  ): Promise<string | null>;
}
