import { contractCapabilities } from './contractCapabilities';
import { useRecordPermission } from '../auth/useRecordPermission';
import { ContractScope } from './ContractScope';
import { ContractActions } from './ContractActions';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatMoney } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { DOCUMENTS_KEY, documentsApi } from './api';
import { FileManager } from './FileManager';
import { ContractNumberModal } from './ContractNumberModal';
import { ContractTermsModal } from './ContractTermsModal';
import { ContractReviewModal } from './ContractReviewModal';
import { ContractSignModal } from './ContractSignModal';
import { ContractJournal } from './ContractJournal';
import { ProjectLaunch } from './ProjectLaunch';
import { useRefreshDocuments } from './useRefreshDocuments';
export function ContractCard({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const recordCan = useRecordPermission();
  const { label } = useReferences();
  const refresh = useRefreshDocuments();
  const confirm = useConfirm();
  const [selected, setSelected] = useState('');
  const [action, setAction] = useState<
    'terms' | 'review' | 'reject' | 'sign' | 'number'
  >();
  const head = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'card', id],
    queryFn: ({ signal }) => documentsApi.get(id, signal),
  });
  const versions = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'versions', id],
    queryFn: ({ signal }) => documentsApi.versions(id, signal),
  });
  const contract = head.data;
  const version =
    versions.data?.find((v) => v.id === selected) ?? versions.data?.[0];
  const capabilities =
    contract && version
      ? contractCapabilities(
          contract,
          version,
          versions.data?.[0]?.id,
          (permission) => recordCan(permission, contract),
        )
      : undefined;
  const send = useMutation({
    mutationFn: async () => {
      if (!version) throw new Error('Выберите редакцию');
      return documentsApi.submit(version.id, version.version);
    },
    onSuccess: refresh,
    onError: refresh,
  });
  const revise = useMutation({
    mutationFn: async () => {
      if (!contract) throw new Error('Договор не загружен');
      return documentsApi.revision(id, contract.version);
    },
    onSuccess: async (created) => {
      setSelected(created.id);
      await refresh();
    },
    onError: refresh,
  });
  const agree = useMutation({
    mutationFn: async () => {
      if (!version) throw new Error('Выберите редакцию');
      if (
        await confirm({
          title: 'Согласовать редакцию',
          message:
            'Подтверждаете согласие обеих сторон с этой редакцией договора и приложения, включая цену, объёмы и сроки?',
          confirmLabel: 'Согласие обеих сторон получено',
        })
      )
        return documentsApi.decide(
          version.id,
          version.version,
          'APPROVED',
          'Согласие обеих сторон с договором и приложением подтверждено',
        );
      return null;
    },
    onSuccess: refresh,
    onError: refresh,
  });
  const closeAction = () => {
    setAction(undefined);
  };
  return (
    <Modal
      title={contract ? `Договор ${contract.number}` : 'Договор'}
      onClose={onClose}
    >
      <ErrorBanner
        error={
          head.error ??
          versions.error ??
          send.error ??
          revise.error ??
          agree.error
        }
      />
      {(head.isPending || versions.isPending) && <Loading />}
      {contract && (
        <>
          <p>
            {contract.title ?? label('contractKind', contract.kind)} ·{' '}
            {version?.status === 'APPROVED' && capabilities?.unsigned
              ? 'Согласован'
              : label('contractStatus', contract.status)}
          </p>
          {contract.dealId && can('deal.read') && (
            <Link to={`/sales?deal=${contract.dealId}`}>Открыть сделку</Link>
          )}
          {contract.clientId && can('client.minimal.read') && (
            <p>
              <Link to={`/clients?client=${contract.clientId}`}>
                Клиент и реквизиты
              </Link>
            </p>
          )}
          <Select
            aria-label="Редакция договора"
            value={version?.id ?? ''}
            options={(versions.data ?? []).map((v) => ({
              value: v.id,
              label: `Редакция ${v.versionNo} · ${label('contractVersionStatus', v.status)}`,
            }))}
            onChange={(value) => {
              setSelected(value);
              setAction(undefined);
            }}
          />
          {version && (
            <>
              <p>
                {version.amount
                  ? `Стоимость: ${formatMoney(version.amount, version.currency)}`
                  : ''}{' '}
                ·{' '}
                {version.startsOn
                  ? formatDate(version.startsOn)
                  : 'Начало не указано'}{' '}
                —{' '}
                {version.endsOn
                  ? formatDate(version.endsOn)
                  : 'Окончание не указано'}
              </p>
              <ContractScope version={version} />
              {can('contract.read') && contract.dealId && (
                <>
                  <FileManager
                    key={`${version.id}:${version.status}`}
                    dealId={contract.dealId}
                    contractVersionId={version.id}
                    uploadTypes={capabilities?.uploadTypes ?? []}
                  />
                  <ContractJournal versionId={version.id} />
                </>
              )}
              {capabilities?.historical && (
                <p className="hint">
                  Историческая редакция: только просмотр. Для действий выберите
                  последнюю редакцию.
                </p>
              )}
              {capabilities && (
                <ContractActions
                  dealId={contract.dealId}
                  versionId={version.id}
                  capabilities={capabilities}
                  busy={send.isPending || revise.isPending || agree.isPending}
                  onAction={setAction}
                  onSend={() => {
                    send.mutate();
                  }}
                  onRevise={() => {
                    revise.mutate();
                  }}
                  onAgree={() => {
                    agree.mutate();
                  }}
                />
              )}
            </>
          )}
          {contract.status === 'SIGNED' &&
            contract.kind === 'CONTRACT' &&
            can('contract.read') && <ProjectLaunch contractId={id} />}
        </>
      )}
      {contract && capabilities?.number && action === 'number' && (
        <ContractNumberModal contract={contract} onClose={closeAction} />
      )}
      {version && capabilities?.terms && action === 'terms' && (
        <ContractTermsModal version={version} onClose={closeAction} />
      )}
      {version &&
        contract?.dealId &&
        ((action === 'review' && capabilities?.review) ||
          (action === 'reject' && capabilities?.decide)) && (
          <ContractReviewModal
            version={version}
            dealId={contract.dealId}
            rejecting={action === 'reject'}
            onClose={closeAction}
          />
        )}
      {version && contract && capabilities?.sign && action === 'sign' && (
        <ContractSignModal
          contract={contract}
          version={version}
          onClose={closeAction}
        />
      )}
    </Modal>
  );
}
