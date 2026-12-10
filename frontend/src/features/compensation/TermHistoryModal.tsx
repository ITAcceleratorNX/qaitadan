import type { PaymentTermResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { Button } from '../../shared/ui/Button';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { VersionHistory } from '../../shared/ui/Versions';
import { useReferences } from '../references/ReferencesContext';
import { paymentTermsApi } from './api';
import { scopeText, TermAmounts } from './format';

/** Все версии той же области оплаты, только чтение (ТЗ №3 §7.1). */
export function TermHistoryModal({
  term,
  on,
  onClose,
}: {
  term: PaymentTermResponse;
  /** День, на который считается статус версии */
  on?: string;
  onClose: () => void;
}) {
  const { label } = useReferences();
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...paymentTermsApi.key(term.employeeId), 'history', term.id],
    (page, signal) =>
      paymentTermsApi.history(term.employeeId, term.id, page, signal),
    { sensitive: true },
  );
  return (
    <Modal title="История условий оплаты" onClose={onClose}>
      <p className="hint">{scopeText(term)}</p>
      <ProtectedError error={error} />
      {error ? null : isPending ? (
        <Loading />
      ) : (
        <VersionHistory
          versions={items}
          on={on}
          label="Версии условий оплаты"
          renderBody={(version) => (
            <>
              <strong>{label('paymentScheme', version.scheme)}</strong>
              <TermAmounts term={version} />
              {version.baseRateCardId && (
                <div className="muted-line">Из базовой ставки</div>
              )}
              {version.comment && <div>{version.comment}</div>}
            </>
          )}
        />
      )}
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Закрыть
        </Button>
      </div>
    </Modal>
  );
}
