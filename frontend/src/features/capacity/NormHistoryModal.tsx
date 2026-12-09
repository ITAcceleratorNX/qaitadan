import type { CapacityNormResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { Button } from '../../shared/ui/Button';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { StatusBadge } from '../../shared/ui/Feedback';
import { VersionHistory } from '../../shared/ui/Versions';
import { useReferences } from '../references/ReferencesContext';
import { normsApi } from './api';
import { measureText, NormTarget, subjectText } from './format';

/** Все версии того же норматива, только чтение (ТЗ №3 §7.1). */
export function NormHistoryModal({
  norm,
  onClose,
}: {
  norm: CapacityNormResponse;
  onClose: () => void;
}) {
  const { label } = useReferences();
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...normsApi.key, 'history', norm.id],
    (page, signal) => normsApi.history(norm.id, page, signal),
  );
  return (
    <Modal title="История норматива" onClose={onClose}>
      <p className="hint">
        {subjectText(norm)} · {measureText(norm, label)}
      </p>
      <ProtectedError error={error} />
      {error ? null : isPending ? (
        <Loading />
      ) : (
        <VersionHistory
          versions={items}
          renderBody={(version) => (
            <>
              Значение: <NormTarget norm={version} />
              {version.comment && <div>{version.comment}</div>}
              {!version.isActive && <StatusBadge>Архив</StatusBadge>}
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
