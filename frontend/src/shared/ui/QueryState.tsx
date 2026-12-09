import { errorMessage, isAccessDenied } from '../api/errors';
import { EmptyState } from './Feedback';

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

/**
 * Ошибка защищённого блока (оплата, ставки, нормативы, финансовый профиль):
 * 403 и 404 — «Данные недоступны» без подробностей, остальное — как обычно.
 * Прежние данные блока при этом не показываются.
 */
export function ProtectedError({ error }: { error: unknown }) {
  if (isAccessDenied(error))
    return (
      <EmptyState
        title="Данные недоступны"
        description="Нет прав на эти данные или они вне вашей области."
      />
    );
  return <ErrorBanner error={error} />;
}
