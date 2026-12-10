import { useStagePrerequisite } from './useStagePrerequisite';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { DEALS_KEY, dealsApi, lossReasonsQuery } from './api';
import { DealDirection, DealStageBadge } from './DealStageBadge';
import {
  EditDealModal,
  FinalProposalModal,
  LoseModal,
  StageModal,
} from './modals';
import { DealChanges } from './DealChanges';
import { ApprovedProposal, DealHistory } from './DealHistory';
import { DealNotes } from './DealNotes';
import { CalculationPanel } from './calculation/CalculationPanel';
import { DealDocuments } from '../documents/DealDocuments';
import { ProposalPanel } from './proposal/ProposalPanel';
import { useCanWriteDeal } from './useCanWriteDeal';
import {
  calculationAt,
  canLoseAt,
  editableAt,
  nextStage,
  STAGE_HINTS,
  type DealStage,
} from './stages';

type Action =
  { kind: 'stage'; to: DealStage } | { kind: 'lose' | 'final' | 'edit' };

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Карточка сделки: основное, коммерческие данные, финальное КП, история.
 * Действия — только доступные; переходы и права всё равно проверяет backend.
 */
export function DealCard({
  dealId,
  onClose,
}: {
  dealId: string;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const { label } = useReferences();
  const canWriteDeal = useCanWriteDeal();
  const [action, setAction] = useState<Action | null>(null);
  const {
    data: deal,
    error,
    isPending,
  } = useQuery({
    queryKey: [...DEALS_KEY, dealId, 'card'],
    queryFn: ({ signal }) => dealsApi.get(dealId, signal),
  });
  const { data: reasons = [] } = useQuery({
    ...lossReasonsQuery,
    enabled: deal?.status === 'LOST',
  });

  const full = deal?.stage !== undefined;
  const stage = deal?.stage;
  const open = deal?.status === 'OPEN';
  const canWrite = !!deal && full && open && canWriteDeal(deal);
  const next = stage && nextStage(stage);
  const prerequisite = useStagePrerequisite(deal, canWrite ? next : null);
  const needsFinal = stage === 'FINAL_PROPOSAL' && !deal?.approvedProposalId;
  const closeAction = () => {
    setAction(null);
  };

  return (
    <Modal
      title={deal?.title ? `№${String(deal.number)} ${deal.title}` : 'Сделка'}
      onClose={onClose}
    >
      <ErrorBanner error={error} />
      {isPending && <Loading />}
      {deal && !full && (
        <dl className="detail-grid">
          <Detail label="Сумма">
            {deal.amount ? formatMoney(deal.amount) : '—'}
          </Detail>
        </dl>
      )}
      {deal && stage && (
        <>
          <div className="card-meta">
            <DealStageBadge
              stage={stage}
              lost={deal.status === 'LOST'}
              label={label}
            />
            <DealDirection directionId={deal.directionId ?? null} />
          </div>
          {open && <p className="hint">{STAGE_HINTS[stage]}</p>}
          {deal.status === 'LOST' && (
            <div className="error-banner" role="status">
              Отказ {deal.lostAt ? formatDateTime(deal.lostAt) : ''}:{' '}
              {reasons.find(({ id }) => id === deal.lostReasonId)?.name ??
                'причина в архиве'}
              {deal.lostComment && ` — ${deal.lostComment}`}
            </div>
          )}
          <dl className="detail-grid">
            <Detail label="Клиент">
              {can('client.minimal.read') ? (
                <Link to={`/clients?client=${deal.clientId ?? ''}`}>
                  {deal.clientName}
                </Link>
              ) : (
                deal.clientName
              )}
            </Detail>
            <Detail label="Ответственный">{deal.responsibleName ?? '—'}</Detail>
            <Detail label="Сумма">
              {deal.amount ? formatMoney(deal.amount) : 'Не указана'}
              {deal.approvedProposalId && (
                <div className="muted-line">из согласованного КП</div>
              )}
            </Detail>
            <Detail label="Ожидаемое закрытие">
              {deal.expectedCloseOn ? formatDate(deal.expectedCloseOn) : '—'}
            </Detail>
            <Detail label="Создана">
              {deal.createdAt ? formatDateTime(deal.createdAt) : '—'}
            </Detail>
            <Detail label="Изменена">
              {deal.updatedAt ? formatDateTime(deal.updatedAt) : '—'}
            </Detail>
          </dl>
          {can('deal.finance.read') && calculationAt(stage) && (
            <CalculationPanel deal={deal} />
          )}
          <ApprovedProposal deal={deal} />
          <ProposalPanel deal={deal} canWrite={canWrite} />
          {can('contract.read') && <DealDocuments deal={deal} />}
          <DealNotes deal={deal} canWrite={canWrite} />
          <details className="card-section card-history">
            <summary>История сделки</summary>
            <DealHistory dealId={deal.id} />
            <DealChanges dealId={deal.id} />
          </details>
        </>
      )}
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Закрыть
        </Button>
        {canWrite && stage && canLoseAt(stage) && (
          <Button
            variant="danger"
            onClick={() => {
              setAction({ kind: 'lose' });
            }}
          >
            Отказ
          </Button>
        )}
        {canWrite && stage && editableAt(stage) && (
          <Button
            variant="secondary"
            onClick={() => {
              setAction({ kind: 'edit' });
            }}
          >
            Изменить
          </Button>
        )}
        {canWrite && stage === 'FINAL_PROPOSAL' && (
          <Button
            onClick={() => {
              setAction({ kind: 'final' });
            }}
          >
            Зафиксировать финальное КП
          </Button>
        )}
        {canWrite && next && !needsFinal && prerequisite && (
          <p className="hint">{prerequisite}</p>
        )}
        {canWrite && next && !needsFinal && (
          <Button
            disabled={!!prerequisite}
            onClick={() => {
              setAction({ kind: 'stage', to: next });
            }}
          >
            Далее: {label('dealStage', next)}
          </Button>
        )}
      </div>
      {deal && action?.kind === 'stage' && (
        <StageModal deal={deal} to={action.to} onClose={closeAction} />
      )}
      {deal && action?.kind === 'lose' && (
        <LoseModal deal={deal} onClose={closeAction} />
      )}
      {deal && action?.kind === 'final' && (
        <FinalProposalModal deal={deal} onClose={closeAction} />
      )}
      {deal && action?.kind === 'edit' && (
        <EditDealModal deal={deal} onClose={closeAction} />
      )}
    </Modal>
  );
}
