import { useQuery } from '@tanstack/react-query';
import { formatDate, formatDateTime } from '../../shared/lib/format';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { DOCUMENTS_KEY, documentsApi } from './api';
const KIND: Record<string, string> = {
  CLIENT: 'Замечания клиента',
  LEGAL: 'Юридическая проверка',
  SENT: 'Отправлено клиенту',
};
export function ContractJournal({ versionId }: { versionId: string }) {
  const reviews = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'reviews', versionId],
    queryFn: ({ signal }) => documentsApi.reviews(versionId, signal),
  });
  const approvals = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'approvals', versionId],
    queryFn: ({ signal }) => documentsApi.approvals(versionId, signal),
  });
  return (
    <section className="card-section">
      <h4>Согласование редакции</h4>
      <ErrorBanner error={reviews.error ?? approvals.error} />
      {(reviews.isPending || approvals.isPending) && <Loading />}
      <ol className="history-list">
        {reviews.data?.map((r) => (
          <li key={r.id}>
            <strong>
              {KIND[r.kind] ?? r.kind}
              {r.clause ? ` · пункт ${r.clause}` : ''}
            </strong>
            <p className="note-text">{r.text}</p>
            <small className="muted-line">
              Получено {formatDate(r.receivedOn)} · записано{' '}
              {formatDateTime(r.createdAt)} · автор {r.actorName ?? 'Сотрудник'}
            </small>
          </li>
        ))}
        {approvals.data?.map((a) => (
          <li key={a.id}>
            <strong>
              {a.decision === 'APPROVED'
                ? 'Редакция согласована'
                : 'Нужна доработка'}{' '}
              · {a.approverRoleName}
            </strong>
            {a.comment && <p className="note-text">{a.comment}</p>}
            <small>{formatDateTime(a.createdAt)}</small>
          </li>
        ))}
      </ol>
      {reviews.data?.length === 0 && approvals.data?.length === 0 && (
        <p className="hint">Записей пока нет.</p>
      )}
    </section>
  );
}
