import { isAccessDenied } from '../../shared/api/errors';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  EmployeeResponse,
  PaymentTermResponse,
} from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { today } from '../../shared/lib/format';
import { Button, buttonClass } from '../../shared/ui/Button';
import {
  DataTable,
  RowActions,
  type Column,
  type RowAction,
} from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../shared/ui/Feedback';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner, ProtectedError } from '../../shared/ui/QueryState';
import { OrNotSet, periodText, VersionBadge } from '../../shared/ui/Versions';
import { NormSummary } from '../capacity/NormSummary';
import { useCanEditPayment, useCanSeeNorms } from '../employees/access';
import { useReferences } from '../references/ReferencesContext';
import { paymentTermsApi } from './api';
import { SalaryDirectionSection } from './SalaryDirectionSection';
import { scopeText, TermAmounts } from './format';
import { TermFilters } from './TermFilters';
import { TermHistoryModal } from './TermHistoryModal';
import { TermModal } from './TermModal';
import { TermVersionModal } from './TermVersionModal';
import { useTermDirections } from './useTermDirections';
import { useTermFilter } from './useTermFilter';
import { AdwaveTermsSection } from '../finance/adwave/AdwaveTermsSection';

type Dialog =
  | { kind: 'create' }
  | { kind: 'history' | 'version' | 'correct'; term: PaymentTermResponse };

/**
 * Вкладка «Оплата» карточки сотрудника (ТЗ №3 §5.1, §6.1): личные условия по
 * схемам, область, сроки и история. Видна только по compensation.read в нужной
 * области — проверяет карточка; суммы приходят только из этого запроса.
 */
export function PaymentTab({ employee }: { employee: EmployeeResponse }) {
  const { label } = useReferences();
  const canWrite =
    useCanEditPayment()(employee) &&
    employee.isActive &&
    !employee.anonymizedAt;
  const { ordinary, hasAdwave, adwaveOnly } = useTermDirections(employee);
  // Обычные условия в AdWave не считаются: прежние остаются только для истории
  const canEditTerms = canWrite && !adwaveOnly;
  const canSeeNorms = useCanSeeNorms()(employee);
  const filter = useTermFilter();
  const { date, specializationId, directionId } = filter;
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => {
    setDialog(undefined);
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [
      ...paymentTermsApi.key(employee.id),
      'list',
      { date, specializationId, directionId },
    ],
    (page, signal) =>
      paymentTermsApi.list(
        employee.id,
        { date, specializationId, directionId },
        page,
        signal,
      ),
    { sensitive: true },
  );

  const columns: Column<PaymentTermResponse>[] = [
    {
      key: 'scheme',
      header: 'Схема и область',
      render: (term) => (
        <>
          {label('paymentScheme', term.scheme)}
          <div className="muted-line">{scopeText(term)}</div>
        </>
      ),
    },
    {
      key: 'amounts',
      header: 'Суммы',
      render: (term) => (
        <>
          <TermAmounts term={term} />
          {term.baseRateCardId && (
            <div className="muted-line">Из базовой ставки</div>
          )}
          {term.comment && <div className="muted-line">{term.comment}</div>}
        </>
      ),
    },
    {
      key: 'period',
      header: 'Действует',
      render: (term) => (
        <>
          {periodText(term)}{' '}
          {adwaveOnly ? (
            <StatusBadge tone="neutral">В AdWave не действует</StatusBadge>
          ) : (
            <VersionBadge period={term} on={date || undefined} />
          )}
        </>
      ),
    },
    {
      key: 'reason',
      header: 'Основание',
      render: (term) => (
        <>
          {term.reason}
          <div className="muted-line">
            Записал: <OrNotSet value={term.createdByName} />
          </div>
        </>
      ),
    },
  ];

  function actionsFor(term: PaymentTermResponse): RowAction[] {
    const open = (kind: 'history' | 'version' | 'correct') => () => {
      setDialog({ kind, term });
    };
    // Завершённую версию не продолжают: новые условия — с новой даты
    const editable = canEditTerms && (!term.validTo || term.validTo >= today());
    return [
      { label: 'История', onClick: open('history') },
      ...(editable
        ? [
            { label: 'Новая версия', onClick: open('version') },
            { label: 'Исправить', onClick: open('correct') },
          ]
        : []),
    ];
  }

  return (
    <>
      <SalaryDirectionSection employee={employee} canWrite={canWrite} />
      <section className="card-section" aria-labelledby="payment-terms">
        <div className="card-section-head">
          <h3 id="payment-terms">
            {hasAdwave && !adwaveOnly
              ? `Условия оплаты ${ordinary.map(({ name }) => name).join(', ')}`
              : 'Условия оплаты'}
          </h3>
          <div className="button-row">
            {canSeeNorms && (
              <Link
                className={buttonClass({ variant: 'secondary', size: 'sm' })}
                to="?tab=workload"
              >
                Открыть назначения
              </Link>
            )}
            {canEditTerms && (
              <Button
                size="sm"
                icon="plus"
                onClick={() => {
                  setDialog({ kind: 'create' });
                }}
              >
                Новые условия
              </Button>
            )}
          </div>
        </div>
        {adwaveOnly ? (
          <p className="hint">
            Сотрудник работает только в AdWave: его оплату задают «Условия
            оплаты AdWave» ниже.
            {total > 0 &&
              ' Обычные условия в списке не действуют, они остались для истории.'}
          </p>
        ) : (
          <>
            <p className="hint">
              Суммы в тенге. Каждое изменение — новая версия: прежние условия
              остаются в истории.
              {hasAdwave && ' В проектах AdWave эти условия не действуют.'}
            </p>
            <TermFilters employee={employee} filter={filter} />
          </>
        )}
        {canSeeNorms && (
          <NormSummary
            employee={employee}
            date={date || today()}
            specializationId={specializationId}
            directionId={directionId}
          />
        )}
        {isAccessDenied(error) ? (
          <ProtectedError error={error} />
        ) : adwaveOnly && !error && total === 0 ? null : (
          <>
            <ErrorBanner error={error} />
            <DataTable
              label="Версии условий"
              columns={columns}
              rows={items}
              rowKey={({ id }) => id}
              actions={(term) => <RowActions actions={actionsFor(term)} />}
              loading={isPending}
              empty={
                <EmptyState
                  title={
                    date
                      ? 'На эту дату условий нет'
                      : specializationId || directionId
                        ? 'Подходящих условий нет'
                        : 'Условия ещё не указаны'
                  }
                />
              }
            />
          </>
        )}
        <LoadMore shown={items.length} total={total} onClick={loadMore} />

        {dialog?.kind === 'create' && (
          <TermModal employee={employee} onClose={close} />
        )}
        {(dialog?.kind === 'version' || dialog?.kind === 'correct') && (
          <TermVersionModal
            term={dialog.term}
            mode={dialog.kind}
            onClose={close}
          />
        )}
        {dialog?.kind === 'history' && (
          <TermHistoryModal
            term={dialog.term}
            on={date || undefined}
            onClose={close}
          />
        )}
      </section>
      <AdwaveTermsSection employee={employee} canWrite={canWrite} />
    </>
  );
}
