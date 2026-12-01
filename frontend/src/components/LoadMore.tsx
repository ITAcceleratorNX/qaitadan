/** Сколько записей показано и кнопка следующей страницы. */
export function LoadMore({
  shown,
  total,
  onClick,
}: {
  shown: number;
  total: number;
  onClick: () => Promise<void>;
}) {
  if (shown >= total) return null;
  return (
    <div className="load-more">
      <span>
        Показано {shown} из {total}
      </span>
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() => void onClick()}
      >
        Показать ещё
      </button>
    </div>
  );
}
