import { useCallback, useState } from 'react';
import {
  listPaymentTerms,
  type Employee,
  type PaymentTerm,
} from '../../api/employees';
import type { PageRequest } from '../../api/page';
import { useAuth } from '../../auth/AuthContext';
import { LoadMore } from '../../components/LoadMore';
import { Modal } from '../../components/Modal';
import { formatDate, formatMoney, today } from '../../format';
import { usePagedList } from '../../hooks/usePagedList';
import { useReferences } from '../../references/ReferencesContext';
import { PaymentTermForm } from './PaymentTermForm';

/** «250 000 ₸ в месяц + 50 000 ₸ за проект» */
function describeAmounts(term: PaymentTerm) {
  const { scheme, currency, fixedAmount, perProjectAmount, unitRate } = term;
  const money = (amount: string) => formatMoney(amount, currency);
  return [
    fixedAmount !== null &&
      (scheme === 'MANUAL'
        ? money(fixedAmount)
        : `${money(fixedAmount)} в месяц`),
    perProjectAmount !== null && `${money(perProjectAmount)} за проект`,
    unitRate !== null &&
      `${money(unitRate)} за единицу: ${term.workUnit?.name}`,
  ]
    .filter(Boolean)
    .join(' + ');
}

function isCurrent({ validFrom, validTo }: PaymentTerm) {
  const date = today();
  return validFrom <= date && (validTo === null || validTo >= date);
}

type PaymentTermsModalProps = {
  employee: Employee;
  onClose: () => void;
};

/** История условий оплаты; с правом compensation.write их можно менять. */
export function PaymentTermsModal({
  employee,
  onClose,
}: PaymentTermsModalProps) {
  const { can } = useAuth();
  const { label } = useReferences();
  const canWrite = can('compensation.write') && !employee.anonymizedAt;
  /** undefined — форма закрыта, null — новые условия, иначе исправление */
  const [editing, setEditing] = useState<PaymentTerm | null | undefined>();

  const { items, total, loading, error, reload, loadMore } = usePagedList(
    useCallback(
      (page: PageRequest) => listPaymentTerms(employee.id, page),
      [employee.id],
    ),
  );

  return (
    <Modal title={`Оплата: ${employee.fullName}`} onClose={onClose}>
      {editing !== undefined ? (
        <PaymentTermForm
          employeeId={employee.id}
          term={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            void reload();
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
          {error && (
            <div className="error-banner" role="alert">
              {error}
            </div>
          )}
          {loading && <div className="state">Загрузка…</div>}
          {!loading && items.length === 0 && (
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
                    onClick={() => setEditing(term)}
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
                onClick={() => setEditing(null)}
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
