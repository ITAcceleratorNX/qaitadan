import { errorMessage } from '../api/errors';

/** Ошибка загрузки или действия над списком. */
export function ErrorBanner({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div className="error-banner" role="alert">
      {errorMessage(error)}
    </div>
  );
}

export function Loading({ text = 'Загрузка…' }: { text?: string }) {
  return (
    <div className="state" role="status">
      <span className="state-inline">
        <span className="spinner" aria-hidden="true" />
        {text}
      </span>
    </div>
  );
}
