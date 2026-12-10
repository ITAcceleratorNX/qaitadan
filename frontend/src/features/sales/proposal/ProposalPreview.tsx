import { useQuery } from '@tanstack/react-query';
import { formatDate, formatMoney } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { Modal } from '../../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useReferences } from '../../references/ReferencesContext';
import { DEALS_KEY, proposalsApi } from '../api';

/** Использует отдельный клиентский ответ API, не финансовую карточку расчёта. */
export function ProposalPreview({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { label, workUnits } = useReferences();
  const { data, error, isPending } = useQuery({
    queryKey: [...DEALS_KEY, 'proposal-preview', id],
    queryFn: ({ signal }) => proposalsApi.preview(id, signal),
  });
  return (
    <Modal title="Просмотр КП для клиента" onClose={onClose}>
      <ErrorBanner error={error} />
      {isPending && <Loading />}
      {data && (
        <article className="proposal-sheet">
          <h2>
            {data.title} №{data.number}
          </h2>
          <p>
            {data.clientName} · {data.dealTitle}
          </p>
          <p className="muted-line">
            {formatDate(data.createdAt)}
            {data.validUntil
              ? ` · Действует до ${formatDate(data.validUntil)}`
              : ''}
          </p>
          <h3>Состав работ</h3>
          <ul className="plain-list">
            {data.services.map((service, index) => (
              <li key={index}>
                <span>
                  {service.name} · {label('serviceType', service.billingType)}
                </span>
                <strong>
                  {service.volume
                    ? `${service.volume} ${workUnits.find((unit) => unit.id === service.workUnitId)?.name ?? ''}`
                    : `Количество: ${service.quantity}`}
                </strong>
              </li>
            ))}
          </ul>
          {data.services.length > 0 && (
            <p className="proposal-total">
              <strong>
                {data.projectPrice ? 'Стоимость проекта' : 'Итого'}:{' '}
                {formatMoney(data.totalAmount, data.currency)}
              </strong>
            </p>
          )}
        </article>
      )}
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Закрыть просмотр
        </Button>
      </div>
    </Modal>
  );
}
