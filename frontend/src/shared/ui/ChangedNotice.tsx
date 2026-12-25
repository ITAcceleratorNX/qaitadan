import { useFormContext } from 'react-hook-form';
import { Button } from './Button';

/** Запись изменили, пока заполняли форму: что именно и кнопка, чтобы продолжить с новой. */
export function ChangedNotice({
  changes,
  onAccept,
}: {
  /** Пусто — сказать точнее нечего */
  changes: string[];
  onAccept: () => void;
}) {
  const { clearErrors } = useFormContext();
  return (
    <div className="hint is-warning" role="alert">
      <div>Пока вы заполняли форму, запись изменили.</div>
      {changes.map((change) => (
        <div key={change}>{change}</div>
      ))}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          clearErrors('root');
          onAccept();
        }}
      >
        Обновить запись
      </Button>{' '}
      Введённые данные останутся в форме.
    </div>
  );
}
