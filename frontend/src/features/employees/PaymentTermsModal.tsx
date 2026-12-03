import { useState } from 'react';
import type {
  EmployeeResponse,
  PaymentTermResponse,
} from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { formatDate, formatMoney, today } from '../../shared/lib/format';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { paymentTermsApi } from './api';
import { PaymentTermForm } from './PaymentTermForm';

/** «250 000 ₸ в месяц + 50 000 ₸ за проект» */
function describeAmounts(term: PaymentTermResponse) {
  const { scheme, currency, fixedAmount, perProjectAmount, unitRate } = term;
  const money = (amount: string) => formatMoney(amount, currency);
  return [
    fixedAmount !== null &&
      (scheme === 'MANUAL'
        ? money(fixedAmount)
        : `${money(fixedAmount)} в месяц`),
    perProjectAmount !== null && `${money(perProjectAmount)} за проект`,
    unitRate !== null &&
      `${money(unitRate)} за единицу: ${term.workUnit?.name ?? ''}`,
  ]
    .filter(Boolean)
    .join(' + ');
}

function isCurrent({ validFrom, validTo }: PaymentTermResponse) {
  const date = today();
  return validFrom <= date && (validTo === null || validTo >= date);
}

/** История условий оплаты; с правом compensation.write их можно менять. */
export function PaymentTermsModal({
  employee,
  onClose,
}: {
  employee: EmployeeResponse;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const { label } = useReferences();
  const canWrite = can('compensation.write') && !employee.anonymizedAt;
  /** undefined — форма закрыта, null — новые условия, иначе исправление */
  const [editing, setEditing] = useState<PaymentTermResponse | null>();
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    paymentTermsApi.key(employee.id),
    (page, signal) => paymentTermsApi.list(employee.id, page, signal),
  );

  return (
    <Modal title={`Оплата: ${employee.fullName}`} onClose={onClose}>
      {editing !== undefined ? (
        <PaymentTermForm
          employeeId={employee.id}
          term={editing}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      ) : (
        <>
          {canWrite && (
            <p className="hint">
              Новые условия действуют с выбранной даты, прежние заканчиваются
              накануне и остаются в истории. Уже созданные проекты не изменятся.
            </p>
          )}
          <ErrorBanner error={error} />
          {isPending && <Loading />}
          {!isPending && items.length === 0 && (
            <div className="state">Условия ещё не указаны</div>
          )}
          {items.map((term) => (
            <div className="item-row" key={term.id}>
              <div className="term-head">
                <strong>
                  {describeAmounts(term) || label('paymentScheme', term.scheme)}
                </strong>
                {isCurrent(term) && (
                  <span className="status-pill on">Действуют</span>
                )}
              </div>
              <div className="muted-line">
                {label('paymentScheme', term.scheme)} · с{' '}
                {formatDate(term.validFrom)}{' '}
                {term.validTo
                  ? `по ${formatDate(term.validTo)}`
                  : 'без даты окончания'}
              </div>
              {term.comment && <div>{term.comment}</div>}
              {canWrite && (
                <div>
                  <button
                    className="btn btn-ghost"
                    type="button"
                    onClick={() => {
                      setEditing(term);
                    }}
                  >
                    Исправить ошибку
                  </button>
                </div>
              )}
            </div>
          ))}
          <LoadMore shown={items.length} total={total} onClick={loadMore} />
          <div className="modal-actions">
            <button
              className="btn btn-secondary"
              type="button"
              onClick={onClose}
            >
              Закрыть
            </button>
            {canWrite && (
              <button
                className="btn"
                type="button"
                onClick={() => {
                  setEditing(null);
                }}
              >
                Новые условия
              </button>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
