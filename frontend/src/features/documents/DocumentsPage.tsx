import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import type { ContractResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatDate, formatMoney } from '../../shared/lib/format';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import { DataTable, type Column } from '../../shared/ui/DataTable';
import { FilterBar, SearchField } from '../../shared/ui/FilterBar';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Select } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { DOCUMENTS_KEY, documentsApi, type ContractFilter } from './api';
import { ContractCard } from './ContractCard';
import { TemplateRegistry } from './TemplateRegistry';
export default function DocumentsPage() {
  const { can } = useAuth();
  const { label, options, directionId, directions } = useReferences();
  const [tab, setTab] = useState<'contracts' | 'templates'>('contracts');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<
    NonNullable<ContractFilter['status']> | ''
  >('');
  const [kind, setKind] = useState<NonNullable<ContractFilter['kind']> | ''>(
    '',
  );
  const [params, setParams] = useSearchParams();
  const id = params.get('contract');
  const filter = {
    q: useDebouncedValue(q) || undefined,
    directionId,
    status: status || undefined,
    kind: kind || undefined,
  };
  const rows = usePagedQuery(
    [...DOCUMENTS_KEY, 'list', filter],
    (page, signal) => documentsApi.list(filter, page, signal),
  );
  const columns: Column<ContractResponse>[] = [
    {
      key: 'number',
      header: 'Договор / приложение',
      render: (c) => (
        <button
          type="button"
          className="link-button record-link"
          onClick={() => {
            setParams({ contract: c.id });
          }}
        >
          {c.number}
        </button>
      ),
    },
    {
      key: 'title',
      header: 'Проект',
      render: (c) => (
        <>
          {c.title ?? c.dealTitle ?? '—'}
          {c.dealId && can('deal.read') && (
            <div>
              <Link to={`/sales?deal=${c.dealId}`}>Сделка</Link>
            </div>
          )}
        </>
      ),
    },
    {
      key: 'client',
      header: 'Клиент',
      render: (c) =>
        c.clientId ? (
          can('client.minimal.read') ? (
            <Link to={`/clients?client=${c.clientId}`}>
              {c.clientName ?? 'Клиент и реквизиты'}
            </Link>
          ) : (
            (c.clientName ?? 'Данные в договоре')
          )
        ) : (
          '—'
        ),
    },
    {
      key: 'direction',
      header: 'Направление',
      render: (c) =>
        directions.find((d) => d.id === c.directionId)?.name ?? '—',
    },
    {
      key: 'amount',
      header: 'Сумма',
      render: (c) =>
        c.currentVersion?.amount
          ? formatMoney(c.currentVersion.amount, c.currentVersion.currency)
          : '—',
    },
    {
      key: 'status',
      header: 'Статус',
      render: (c) =>
        c.currentVersion?.status === 'APPROVED' && c.status === 'ON_APPROVAL'
          ? 'Согласован'
          : label('contractStatus', c.status),
    },
    {
      key: 'dates',
      header: 'Сроки',
      render: (c) =>
        c.currentVersion?.startsOn
          ? `${formatDate(c.currentVersion.startsOn)} — ${c.currentVersion.endsOn ? formatDate(c.currentVersion.endsOn) : '—'}`
          : 'В редакции договора',
    },
  ];
  return (
    <div className="page-content">
      <div role="group" className="view-toggle" aria-label="Раздел документов">
        <Button
          aria-pressed={tab === 'contracts'}
          variant={tab === 'contracts' ? 'primary' : 'secondary'}
          onClick={() => {
            setTab('contracts');
          }}
        >
          Договоры и приложения
        </Button>
        {can('document_templates.read') && (
          <Button
            aria-pressed={tab === 'templates'}
            variant={tab === 'templates' ? 'primary' : 'secondary'}
            onClick={() => {
              setTab('templates');
            }}
          >
            Шаблоны
          </Button>
        )}
      </div>
      {tab === 'templates' && can('document_templates.read') ? (
        <TemplateRegistry />
      ) : (
        <>
          <FilterBar>
            <SearchField
              label="Поиск по номеру или названию"
              value={q}
              onChange={setQ}
            />
            <Select
              aria-label="Статус договора"
              value={status}
              onChange={(value) => {
                const valid = options('contractStatus').find(
                  (s) => s.value === value,
                );
                setStatus(
                  valid
                    ? (valid.value as NonNullable<ContractFilter['status']>)
                    : '',
                );
              }}
              options={[
                { value: '', label: 'Все статусы' },
                ...options('contractStatus'),
              ]}
            />
            <Select
              aria-label="Тип документа"
              value={kind}
              onChange={(value) => {
                if (value === 'CONTRACT' || value === 'APPENDIX')
                  setKind(value);
                else setKind('');
              }}
              options={[
                { value: '', label: 'Все типы' },
                ...options('contractKind'),
              ]}
            />
          </FilterBar>
          <ErrorBanner error={rows.error} />
          <DataTable
            label="Договоры"
            rows={rows.items}
            columns={columns}
            rowKey={(c) => c.id}
            loading={rows.isPending}
            empty={
              <p className="hint">
                Договоров пока нет. Создайте договор из финального КП в карточке
                сделки.
              </p>
            }
          />
          <LoadMore
            shown={rows.items.length}
            total={rows.total}
            onClick={rows.loadMore}
          />
        </>
      )}
      {id && (
        <ContractCard
          id={id}
          onClose={() => {
            setParams({});
          }}
        />
      )}
    </div>
  );
}
