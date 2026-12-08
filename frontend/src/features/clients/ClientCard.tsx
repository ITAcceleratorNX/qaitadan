import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ClientResponse, ContactResponse } from '../../shared/api/schema';
import { formatDateTime, formatMoney } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { DEALS_KEY, dealsApi } from '../sales/api';
import { DealStageBadge } from '../sales/DealStageBadge';
import { CLIENTS_KEY, clientsApi, contactsApi } from './api';
import { ContactModal } from './ContactModal';

function Detail({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value?.trim() ? value : '—'}</dd>
    </div>
  );
}

function Contacts({
  client,
  canWrite,
}: {
  client: ClientResponse;
  canWrite: boolean;
}) {
  const [editing, setEditing] = useState<ContactResponse | null | 'new'>(null);
  const {
    data = [],
    isPending,
    error,
  } = useQuery({
    queryKey: contactsApi.key(client.id),
    queryFn: ({ signal }) => contactsApi.list(client.id, signal),
  });
  const contacts = data.filter(({ isActive }) => isActive);
  return (
    <section className="card-section" aria-labelledby="client-contacts">
      <div className="card-section-head">
        <h3 id="client-contacts">Контакты</h3>
        {canWrite && (
          <Button
            size="sm"
            variant="secondary"
            icon="plus"
            onClick={() => {
              setEditing('new');
            }}
          >
            Добавить
          </Button>
        )}
      </div>
      <ErrorBanner error={error} />
      {isPending ? (
        <Loading />
      ) : contacts.length === 0 ? (
        <p className="muted-line">Контактов пока нет.</p>
      ) : (
        <ul className="plain-list">
          {contacts.map((contact) => (
            <li key={contact.id}>
              <div>
                <strong>{contact.fullName}</strong>
                {contact.isPrimary && (
                  <StatusBadge tone="info">Основной</StatusBadge>
                )}
                <div className="muted-line">
                  {[contact.position, contact.phone, contact.email]
                    .filter(Boolean)
                    .join(' · ') || 'Без телефона и email'}
                </div>
              </div>
              {canWrite && !contact.anonymizedAt && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(contact);
                  }}
                >
                  Изменить
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing !== null && (
        <ContactModal
          clientId={client.id}
          contact={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

/** Сделки клиента: только те, что видит пользователь. */
function ClientDeals({ clientId }: { clientId: string }) {
  const { label } = useReferences();
  const { data, isPending, error } = useQuery({
    queryKey: [...DEALS_KEY, 'client', clientId],
    queryFn: ({ signal }) => dealsApi.all({ clientId }, signal),
  });
  return (
    <section className="card-section" aria-labelledby="client-deals">
      <div className="card-section-head">
        <h3 id="client-deals">Сделки</h3>
      </div>
      <ErrorBanner error={error} />
      {isPending ? (
        <Loading />
      ) : !data?.length ? (
        <p className="muted-line">Доступных сделок нет.</p>
      ) : (
        <ul className="plain-list">
          {data.map((deal) => (
            <li key={deal.id}>
              <div>
                <Link to={`/sales?deal=${deal.id}`}>
                  №{deal.number} {deal.title ?? ''}
                </Link>
                <div className="muted-line">
                  {deal.amount ? formatMoney(deal.amount) : 'Сумма не указана'}
                  {deal.responsibleName && ` · ${deal.responsibleName}`}
                </div>
              </div>
              {deal.stage && (
                <DealStageBadge
                  stage={deal.stage}
                  lost={deal.status === 'LOST'}
                  label={label}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Карточка клиента: общие данные, реквизиты, контакты и сделки. Поля, которых нет в ответе,
 * пользователю закрыты — их нет и на экране.
 */
export function ClientCard({
  clientId,
  onEdit,
  onClose,
}: {
  clientId: string;
  onEdit: (client: ClientResponse) => void;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const { label } = useReferences();
  const {
    data: client,
    error,
    isPending,
  } = useQuery({
    queryKey: [...CLIENTS_KEY, 'card', clientId],
    queryFn: ({ signal }) => clientsApi.get(clientId, signal),
  });

  const full = client?.version !== undefined;
  const canWrite = can('client.write') && full;
  const requisites = client?.requisites;

  return (
    <Modal title={client?.name ?? 'Клиент'} onClose={onClose}>
      <ErrorBanner error={error} />
      {isPending && <Loading />}
      {client && (
        <>
          <div className="card-meta">
            {client.type && (
              <StatusBadge>{label('clientType', client.type)}</StatusBadge>
            )}
            {client.isActive === false && (
              <StatusBadge tone="warning">Архив</StatusBadge>
            )}
            {client.updatedAt && (
              <span className="muted-line">
                Изменён {formatDateTime(client.updatedAt)}
              </span>
            )}
          </div>
          {client.type !== undefined && (
            <section
              className="card-section"
              aria-labelledby="client-requisites"
            >
              <h3 id="client-requisites">Реквизиты</h3>
              <dl className="detail-grid">
                <Detail
                  label="Юридическое наименование"
                  value={client.legalName}
                />
                <Detail label="БИН/ИИН" value={client.binIin} />
                <Detail label="Адрес" value={requisites?.address} />
                <Detail label="Банк" value={requisites?.bankName} />
                <Detail label="IBAN" value={requisites?.iban} />
                <Detail label="БИК" value={requisites?.bic} />
              </dl>
              {full && client.notes && <p className="hint">{client.notes}</p>}
            </section>
          )}
          {can('client.read') && full && (
            <Contacts client={client} canWrite={canWrite} />
          )}
          {can('deal.read') && <ClientDeals clientId={client.id} />}
        </>
      )}
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Закрыть
        </Button>
        {client && canWrite && (
          <Button
            onClick={() => {
              onEdit(client);
            }}
          >
            Изменить
          </Button>
        )}
      </div>
    </Modal>
  );
}
