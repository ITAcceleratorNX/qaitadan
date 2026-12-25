import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  DealResponse,
  ProposalResponse,
} from '../../../shared/api/schema';
import {
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useAuth } from '../../auth/AuthContext';
import { useReferences } from '../../references/ReferencesContext';
import { DEALS_KEY, proposalsApi } from '../api';
import { useRefreshDeals } from '../useRefreshDeals';
import { CreateCalculatedProposal } from './CreateCalculatedProposal';
import { FileManager } from '../../documents/FileManager';
import { saveDownload } from '../../documents/api';
import { api, unwrap } from '../../../shared/api/client';
import { GeneralProposalModal } from './GeneralProposalModal';
import { ProposalPreview } from './ProposalPreview';
import { useProposalEditing, useProposalFiles } from './useProposalEditing';

export function ProposalPanel({
  deal,
  canWrite,
}: {
  deal: DealResponse;
  canWrite: boolean;
}) {
  const { can } = useAuth();
  const { label } = useReferences();
  const refresh = useRefreshDeals();
  const [creating, setCreating] = useState(false);
  const [general, setGeneral] = useState<{
    proposal?: ProposalResponse;
    revising?: boolean;
  }>();
  const download = useMutation({
    mutationFn: async (id: string) => {
      saveDownload(
        await unwrap(
          api.GET('/api/v1/proposals/{id}/pdf', { params: { path: { id } } }),
        ),
      );
    },
  });
  const [preview, setPreview] = useState<string>();
  const proposals = useQuery({
    queryKey: [...DEALS_KEY, deal.id, 'proposals'],
    queryFn: ({ signal }) => proposalsApi.list(deal.id, signal),
  });
  const { files, needsFile } = useProposalFiles(deal.id, proposals.data);
  const send = useMutation({
    mutationFn: (p: ProposalResponse) => proposalsApi.send(p.id, p.version),
    onSuccess: refresh,
  });
  const {
    generalEditable,
    editable,
    sourceReplaced,
    canChange,
    error: calculationError,
  } = useProposalEditing(deal, canWrite);
  return (
    <section className="card-section" aria-labelledby="deal-proposals">
      <div className="card-section-head">
        <h3 id="deal-proposals">Коммерческие предложения</h3>
        {canWrite &&
          ['QUALIFICATION', 'FIRST_CALL'].includes(deal.stage ?? '') && (
            <Button
              variant="secondary"
              onClick={() => {
                setGeneral({});
              }}
            >
              Общее КП
            </Button>
          )}
        {editable && can('deal.finance.read') && (
          <Button
            variant="secondary"
            onClick={() => {
              setCreating(true);
            }}
          >
            Создать КП из расчёта
          </Button>
        )}
      </div>
      <ErrorBanner
        error={
          proposals.error ?? send.error ?? download.error ?? calculationError
        }
      />
      {proposals.isPending && <Loading />}
      {proposals.data?.length === 0 && (
        <p className="hint">Версий КП ещё нет.</p>
      )}
      <ol className="history-list">
        {proposals.data?.map((p) => (
          <li key={p.id}>
            <div className="history-head">
              <strong>
                №{p.number} · {label('proposalKind', p.kind)} ·{' '}
                {p.kind === 'GENERAL'
                  ? (p.documentInfo?.title ?? 'Общее КП')
                  : formatMoney(p.totalAmount, p.currency)}
              </strong>
              <span>{label('proposalStatus', p.status)}</span>
            </div>
            <p className="muted-line">
              {formatDateTime(p.createdAt)} ·{' '}
              {p.sourceCalculationId
                ? 'Из зафиксированного расчёта'
                : 'Внешняя версия без связи с расчётом'}
            </p>
            {p.confirmation && (
              <p>
                Подтверждение клиента: {formatDate(p.confirmation.confirmedOn)}{' '}
                · {p.confirmation.comment}
              </p>
            )}
            {p.documentInfo && (
              <p className="hint">Основание: {p.documentInfo.reason}</p>
            )}
            {p.kind === 'GENERAL' &&
              p.status === 'DRAFT' &&
              !['QUALIFICATION', 'FIRST_CALL'].includes(deal.stage ?? '') && (
                <p className="hint">
                  Общее КП доступно на этапах 1.2–1.3. На текущем этапе
                  используйте КП из расчёта.
                </p>
              )}
            {sourceReplaced(p) && (
              <p className="hint">
                Устаревшее КП: его расчёт заменён. Используйте КП из актуального
                расчёта; эта версия сохранена в истории.
              </p>
            )}
            <div className="modal-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setPreview(p.id);
                }}
              >
                Просмотр для клиента
              </Button>
              <Button
                variant="secondary"
                disabled={download.isPending}
                onClick={() => {
                  download.mutate(p.id);
                }}
              >
                Скачать PDF
              </Button>
              {generalEditable &&
                p.kind === 'GENERAL' &&
                p.status === 'DRAFT' && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setGeneral({ proposal: p });
                    }}
                  >
                    Изменить название
                  </Button>
                )}
              {canChange(p) && p.status !== 'DRAFT' && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setGeneral({ proposal: p, revising: true });
                  }}
                >
                  Новая редакция
                </Button>
              )}
              {canChange(p) && p.status === 'DRAFT' && (
                <Button
                  disabled={send.isPending || needsFile(p)}
                  onClick={() => {
                    send.mutate(p);
                  }}
                >
                  Отметить отправленным
                </Button>
              )}
            </div>
            {canChange(p) && p.status === 'DRAFT' && needsFile(p) && (
              <p className="hint">
                {files.isError
                  ? 'Не удалось проверить файл КП.'
                  : files.isPending
                    ? 'Проверяем файл КП…'
                    : 'Прикрепите файл этой версии общего КП перед отправкой.'}
              </p>
            )}
            <FileManager
              key={`${p.id}:${p.status}`}
              dealId={deal.id}
              proposalId={p.id}
              uploadTypes={
                canWrite && deal.status === 'OPEN'
                  ? [
                      ...(p.status === 'DRAFT' && canChange(p)
                        ? (['PROPOSAL'] as const)
                        : []),
                      ...(canChange(p) &&
                      p.kind === 'FINAL' &&
                      p.status === 'SENT' &&
                      deal.stage === 'FINAL_PROPOSAL'
                        ? (['CONFIRMATION'] as const)
                        : []),
                    ]
                  : []
              }
            />
          </li>
        ))}
      </ol>
      {general && (
        <GeneralProposalModal
          dealId={deal.id}
          proposal={general.proposal}
          revising={general.revising}
          onClose={() => {
            setGeneral(undefined);
          }}
        />
      )}
      {creating && (
        <CreateCalculatedProposal
          deal={deal}
          onClose={() => {
            setCreating(false);
          }}
        />
      )}
      {preview && (
        <ProposalPreview
          id={preview}
          onClose={() => {
            setPreview(undefined);
          }}
        />
      )}
    </section>
  );
}
