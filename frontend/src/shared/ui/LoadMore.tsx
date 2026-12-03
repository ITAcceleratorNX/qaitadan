import { Button } from './Button';

/** Сколько записей показано и кнопка следующей страницы. */
export function LoadMore({
  shown,
  total,
  onClick,
}: {
  shown: number;
  total: number;
  onClick: () => unknown;
}) {
  if (shown >= total) return null;
  return (
    <div className="load-more">
      <span>
        Показано {shown} из {total}
      </span>
      <Button variant="secondary" onClick={() => void onClick()}>
        Показать ещё
      </Button>
    </div>
  );
}
