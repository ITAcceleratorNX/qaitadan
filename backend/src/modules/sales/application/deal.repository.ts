import type { AccessContext, Permission } from '../../../access/policy';
import type { Page, PageRequest } from '../../../platform/http/page';
import type { DealStage, DealStatus } from '../domain/deal-policy';
import type {
  DealFields,
  DealFilter,
  DealLabels,
  DealRecord,
} from './sales.types';

export interface DealChange extends Partial<DealFields> {
  readonly stage?: DealStage;
  readonly status?: DealStatus;
  readonly responsibleUserId?: string;
  readonly approvedProposalId?: string | null;
  readonly lostReasonId?: string;
  readonly lostComment?: string;
  readonly lostAt?: Date;
  readonly wonAt?: Date;
}
export abstract class DealRepository {
  abstract claimWork(
    access: AccessContext,
    id: string,
    anchor: import('../../../access/policy').WorkAnchor,
  ): Promise<void>;
  abstract forProject(
    access: AccessContext,
    id: string,
    projectId: string,
    permission: Permission,
  ): Promise<DealRecord>;
  abstract claimProject(
    access: AccessContext,
    id: string,
    projectId: string,
    permission: Permission,
  ): Promise<void>;
  abstract list(
    access: AccessContext,
    filter: DealFilter,
  ): Promise<Page<DealRecord>>;
  abstract atStage(
    access: AccessContext,
    permission: Permission,
    where: { stage: DealStage; status: DealStatus },
    page: PageRequest,
  ): Promise<Page<DealRecord>>;
  abstract get(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<DealRecord>;
  abstract claim(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ): Promise<void>;
  abstract create(actorId: string, fields: DealFields): Promise<DealRecord>;
  abstract save(
    id: string,
    actorId: string,
    fields: DealChange,
  ): Promise<DealRecord>;
  abstract assertLinks(
    access: AccessContext,
    fields: DealFields,
    before?: DealRecord,
  ): Promise<void>;
  abstract assertResponsible(
    userId: string,
    directionId: string | null,
  ): Promise<void>;
  /** Код действующей причины проигрыша; архивную выбрать нельзя. */
  abstract lossReasonCode(id: string): Promise<string>;
  abstract hasApprovedFinal(deal: DealRecord): Promise<boolean>;
  /** Индивидуальное КП отправлено клиенту — из CRM или с отметкой «вне CRM» на 1.5. */
  abstract hasSentIndividual(dealId: string): Promise<boolean>;
  abstract recordStage(
    before: DealRecord | null,
    after: DealRecord,
    actorId: string,
    at: Date,
    comment?: string,
  ): Promise<void>;
  /** Названия клиента и имя ответственного по id сделки. */
  abstract labels(
    deals: readonly DealRecord[],
  ): Promise<Map<string, DealLabels>>;
  abstract history(
    access: AccessContext,
    id: string,
    after?: string,
  ): Promise<{ items: object[]; nextCursor: string | null }>;
}
