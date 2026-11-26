function formatRu(iso: string | null | undefined) {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}.${m}.${y}`;
}

export function CardDates({
  validFrom,
  validTo,
}: {
  validFrom?: string | null;
  validTo?: string | null;
}) {
  const from = formatRu(validFrom);
  const to = formatRu(validTo);

  if (!from && !to) {
    return <div className="card-dates muted">Срок не указан</div>;
  }

  return (
    <div className="card-dates">
      <span>
        <small>с</small> {from ?? '—'}
      </span>
      <span className="card-dates-sep">→</span>
      <span>
        <small>по</small> {to ?? 'бессрочно'}
      </span>
    </div>
  );
}

/** Today as YYYY-MM-DD in local timezone */
export function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
