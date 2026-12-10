import { useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { DealResponse } from '../../../shared/api/schema';
import { formatMoney } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { Modal } from '../../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useToast } from '../../../shared/ui/Toast';
import { proposalsApi } from '../api';
import { calculationsApi, calculationsKey } from '../calculation/api';
import { useRefreshDeals } from '../useRefreshDeals';

export function CreateCalculatedProposal({
  deal,
  onClose,
}: {
  deal: DealResponse;
  onClose: () => void;
}) {
  const refresh = useRefreshDeals();
  const requestKey = useRef(crypto.randomUUID());
  const toast = useToast();
  const list = useQuery({
    queryKey: [...calculationsKey(deal.id), 'list'],
    queryFn: ({ signal }) => calculationsApi.list(deal.id, signal),
  });
  const fixed = list.data?.find((c) => c.status === 'FIXED');
  const kind = deal.stage === 'FINAL_PROPOSAL' ? 'FINAL' : 'INDIVIDUAL';
  const create = useMutation({
    mutationFn: () => {
      if (!fixed) throw new Error('Сначала зафиксируйте расчёт проекта');
      return proposalsApi.fromCalculation(deal.id, {
        calculationId: fixed.id,
        requestKey: requestKey.current,
        kind,
      });
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Черновик КП создан из расчёта');
      onClose();
    },
  });
  return (
    <Modal
      title={
        kind === 'FINAL' ? 'Создать финальное КП' : 'Создать индивидуальное КП'
      }
      onClose={onClose}
    >
      <ErrorBanner error={list.error ?? create.error} />
      {list.isPending && <Loading />}
      {!list.isPending && !list.error && !fixed && (
        <p className="hint">
          Сначала зафиксируйте расчёт проекта на этапах 1.4–1.6.
        </p>
      )}
      {fixed && (
        <>
          <p>
            Источник: расчёт №{fixed.number}. Цена проекта:{' '}
            <strong>{formatMoney(fixed.price ?? '0')}</strong>.
          </p>
          <ul className="plain-list">
            {fixed.services.map((service) => (
              <li key={service.serviceId}>
                <span>{service.name}</span>
                {service.volume && <strong>{service.volume}</strong>}
              </li>
            ))}
          </ul>
          <p className="hint">
            Цена и состав переносятся из этой версии расчёта. Изменение условий
            требует нового расчёта и КП.
          </p>
        </>
      )}
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Отмена
        </Button>
        <Button
          disabled={!fixed || create.isPending || !!list.error}
          onClick={() => {
            create.mutate();
          }}
        >
          {create.isPending ? 'Создание…' : 'Создать черновик КП'}
        </Button>
      </div>
    </Modal>
  );
}
