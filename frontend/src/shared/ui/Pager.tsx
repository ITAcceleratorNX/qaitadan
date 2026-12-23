import { Button } from './Button';

/** Страницы таблицы: какие строки показаны и переход вперёд и назад. */
export function Pager({
  page,
  limit,
  total,
  onChange,
}: {
  page: number;
  limit: number;
  total: number;
  onChange: (page: number) => void;
}) {
  if (total <= limit && page === 1) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  return (
    <nav className="load-more" aria-label="Страницы">
      <Button
        variant="secondary"
        size="sm"
        disabled={page <= 1}
        onClick={() => {
          onChange(page - 1);
        }}
      >
        Назад
      </Button>
      <span>
        {from}–{to} из {total}
      </span>
      <Button
        variant="secondary"
        size="sm"
        disabled={to >= total}
        onClick={() => {
          onChange(page + 1);
        }}
      >
        Вперёд
      </Button>
    </nav>
  );
}
