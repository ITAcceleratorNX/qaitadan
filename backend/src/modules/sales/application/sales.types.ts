import type { PageRequest } from '../../../platform/http/page';
import type { DealStage, DealStatus } from '../domain/deal-policy';
import type {
  ProposalKind,
  ProposalLine,
  ProposalStatus,
} from '../domain/proposal';

export interface ClientRequisites {
  readonly address?: string | null;
  readonly bankName?: string | null;
  readonly iban?: string | null;
  readonly bic?: string | null;
}
export interface ClientFields {
  readonly name: string;
  readonly type: 'LEGAL_ENTITY' | 'SOLE_PROPRIETOR' | 'INDIVIDUAL';
  readonly legalName?: string | null;
  readonly binIin?: string | null;
  readonly requisites?: ClientRequisites | null;
  readonly notes?: string | null;
  readonly isActive?: boolean;
}
export interface ClientFilter extends PageRequest {
  readonly q?: string;
  readonly status?: 'active' | 'archived' | 'all';
}
export interface ContactFields {
  readonly fullName: string;
  readonly position?: string | null;
  readonly phone?: string | null;
  readonly email?: string | null;
  readonly isPrimary?: boolean;
  readonly isActive?: boolean;
  readonly consent?: {
    readonly givenOn: string;
    readonly basis: 'CONTRACT' | 'WRITTEN' | 'OTHER';
    readonly documentRef?: string | null;
  } | null;
}
export interface DealFields {
  readonly title: string;
  readonly clientId: string;
  readonly contactId?: string | null;
  readonly directionId?: string | null;
  readonly amount?: string | null;
  readonly expectedCloseOn?: string | null;
}
export interface DealFilter extends PageRequest {
  readonly q?: string;
  readonly directionId?: string;
  readonly newLeads?: boolean;
  readonly stage?: DealStage;
  readonly status?: DealStatus;
  readonly responsibleUserId?: string;
  readonly clientId?: string;
  /** Период по дате создания, бизнес-даты включительно. */
  readonly createdFrom?: string;
  readonly createdTo?: string;
}
export interface ProposalFields {
  readonly kind: ProposalKind;
  readonly currency: string;
  /** Снимок курса берётся из справочника именно за эту дату. */
  readonly fxRateDate?: string | null;
  readonly discountAmount?: string;
  readonly validUntil?: string | null;
  readonly items: readonly ProposalLine[];
}
export interface DealRecord {
  readonly id: string;
  readonly number: number;
  readonly title: string;
  readonly clientId: string;
  readonly contactId: string | null;
  readonly responsibleUserId: string;
  readonly directionId: string | null;
  readonly stage: DealStage;
  readonly status: DealStatus;
  readonly amount: string | null;
  readonly expectedCloseOn: string | null;
  readonly lostReasonId: string | null;
  readonly lostComment: string | null;
  readonly lostAt: Date | null;
  readonly wonAt: Date | null;
  readonly approvedProposalId: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
/** Подписи для списка и карточки: только для чтения, в журнал изменений не попадают. */
export interface DealLabels {
  readonly clientName: string;
  readonly responsibleName: string;
}
export interface ProposalRecord {
  readonly documentInfo?: {
    readonly title: string;
    readonly reason: string;
    readonly origin: string;
  } | null;
  readonly confirmation?: {
    readonly confirmedOn: string;
    readonly comment: string;
    readonly createdById: string;
    readonly createdAt: Date;
  } | null;
  readonly sourceCalculationId?: string | null;
  readonly id: string;
  readonly dealId: string;
  readonly versionNo: number;
  /** Порядковый номер КП в сделке (без расчётов): его видят сотрудники и клиент. */
  readonly number: number;
  readonly kind: ProposalKind;
  readonly status: ProposalStatus;
  readonly currency: string;
  readonly fxRate: string | null;
  readonly fxRateDate: string | null;
  readonly totalAmount: string;
  readonly discountAmount: string;
  readonly validUntil: string | null;
  readonly lockedAt: Date | null;
  readonly approvedAt: Date | null;
  readonly approvedById: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly items: readonly (ProposalLine & {
    readonly id: string;
    readonly lineNo: number;
    readonly totalPrice: string;
  })[];
}
/** Сводка строки списка: сделки — только видимые, контакт — основной действующий. */
export interface ClientSummary {
  readonly deals: number;
  readonly openDeals: number;
  readonly primaryContact: {
    readonly fullName: string;
    readonly phone: string | null;
    readonly email: string | null;
  } | null;
}
