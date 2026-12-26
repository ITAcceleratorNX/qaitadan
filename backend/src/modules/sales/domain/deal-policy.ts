import { DomainError } from '../../../platform/errors/domain-error';

export const DEAL_STAGES = [
  'NEW_LEAD',
  'QUALIFICATION',
  'FIRST_CALL',
  'PROJECT_CALCULATION',
  'INDIVIDUAL_PROPOSAL',
  'SECOND_CALL',
  'FINAL_PROPOSAL',
  'CONTRACT_APPROVAL',
  'CONTRACT_SIGNED',
] as const;
export type DealStage = (typeof DEAL_STAGES)[number];
export type DealStatus = 'OPEN' | 'WON' | 'LOST';
export interface DealState {
  readonly stage: DealStage;
  readonly status: DealStatus;
  readonly directionId: string | null;
}

export function assertOpen(deal: DealState): void {
  if (deal.status !== 'OPEN') throw new DomainError('DEAL_CLOSED');
}
export type DealNoteKind =
  'NEED' | 'COMMUNICATION' | 'EXTERNAL_DATA' | 'COMMENT';
/** Журнал ведут по открытой сделке; внешние данные — только на 1.4–1.7. */
export function assertNoteAllowed(deal: DealState, kind: DealNoteKind): void {
  assertOpen(deal);
  const at = DEAL_STAGES.indexOf(deal.stage);
  if (kind === 'EXTERNAL_DATA' && (at < 3 || at > 6))
    throw new DomainError('DEAL_NOTE_EXTERNAL_STAGE');
}
export function assertSalesEditable(deal: DealState): void {
  assertOpen(deal);
  if (DEAL_STAGES.indexOf(deal.stage) >= 7)
    throw new DomainError('DEAL_STAGE_INVALID');
}
export function assertDirection(deal: DealState): void {
  if (DEAL_STAGES.indexOf(deal.stage) >= 3 && !deal.directionId) {
    throw new DomainError('DEAL_DIRECTION_REQUIRED');
  }
}
/** Калькулятор проекта работает на 1.4–1.6; на 1.7 выбранная версия закреплена. */
export function assertCalculable(deal: DealState): void {
  const at = DEAL_STAGES.indexOf(deal.stage);
  if (deal.status !== 'OPEN' || at < 3 || at > 5)
    throw new DomainError('CALCULATION_STAGE_INVALID');
}
export interface AdvanceChecks {
  readonly hasFinalProposal: boolean;
  readonly hasFixedCalculation: boolean;
  /** Индивидуальное КП отправлено из CRM или отмечено как подготовленное вне её */
  readonly hasSentProposal: boolean;
}
export function advanceDeal(
  deal: DealState,
  to: DealStage,
  checks: AdvanceChecks,
): DealStage {
  assertOpen(deal);
  const next = DEAL_STAGES.indexOf(deal.stage) + 1;
  // Подписание — только из модуля договоров (PR-4).
  if (DEAL_STAGES[next] !== to || next >= 8)
    throw new DomainError('DEAL_STAGE_INVALID');
  assertDirection({ ...deal, stage: to });
  if (
    (to === 'INDIVIDUAL_PROPOSAL' || to === 'FINAL_PROPOSAL') &&
    !checks.hasFixedCalculation
  )
    throw new DomainError('CALCULATION_REQUIRED');
  if (to === 'SECOND_CALL' && !checks.hasSentProposal)
    throw new DomainError('SENT_PROPOSAL_REQUIRED');
  if (to === 'CONTRACT_APPROVAL' && !checks.hasFinalProposal)
    throw new DomainError('FINAL_PROPOSAL_REQUIRED');
  return to;
}
export function assertCanLose(
  deal: DealState,
  reasonId: string,
  comment: string,
): void {
  if (DEAL_STAGES.indexOf(deal.stage) >= 7)
    throw new DomainError('DEAL_LOSS_NOT_ALLOWED');
  assertOpen(deal);
  if (!reasonId || !comment.trim())
    throw new DomainError('DEAL_LOSS_REASON_REQUIRED');
}
export function returnDeal(deal: DealState, comment: string): DealStage {
  assertOpen(deal);
  if (deal.stage !== 'CONTRACT_APPROVAL' || !comment.trim())
    throw new DomainError('DEAL_STAGE_INVALID');
  throw new DomainError('DOCUMENT_RETURN_NOT_APPROVED');
}

/** Подписание вызывается только после проверенного договора, из публичного фасада. */
export function signDeal(deal: DealState): DealStage {
  assertOpen(deal);
  if (deal.stage !== 'CONTRACT_APPROVAL')
    throw new DomainError('DEAL_STAGE_INVALID');
  return 'CONTRACT_SIGNED';
}
