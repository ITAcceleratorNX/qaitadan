import { formatDate } from '../lib/format';

export function CardDates({
  validFrom,
  validTo,
}: {
  validFrom: string | null;
  validTo: string | null;
}) {
  if (!validFrom && !validTo) {
    return <div className="card-dates muted">Срок не указан</div>;
  }

  return (
    <div className="card-dates">
      <span>
        <small>с</small> {validFrom ? formatDate(validFrom) : '—'}
      </span>
      <span className="card-dates-sep">→</span>
      <span>
        <small>по</small> {validTo ? formatDate(validTo) : 'бессрочно'}
      </span>
    </div>
  );
}
