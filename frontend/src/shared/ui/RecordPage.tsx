import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/errors';
import { EmptyState } from './Feedback';
import { Icon } from './Icon';
import { ErrorBanner, Loading } from './QueryState';

/** Заголовок карточки записи: возврат к списку, название, статус и действия. */
export function RecordHeader({
  backTo,
  backLabel,
  title,
  badges,
  actions,
}: {
  backTo: string;
  /** «К списку сотрудников» */
  backLabel: string;
  title: ReactNode;
  badges?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="record-header">
      <Link className="back-link" to={backTo}>
        <Icon name="chevronLeft" />
        {backLabel}
      </Link>
      <div className="page-header">
        <div>
          <h2>{title}</h2>
          {badges && <div className="record-badges">{badges}</div>}
        </div>
        {actions && <div className="page-header-actions">{actions}</div>}
      </div>
    </div>
  );
}

/**
 * Загрузка карточки по id из адреса. 404 и 403 не раскрывают, есть ли запись:
 * «нет такой» и «нет доступа» для пользователя — один ответ (ТЗ №3 §7.3).
 */
export function RecordState({
  isPending,
  error,
  backTo,
  backLabel,
}: {
  isPending: boolean;
  error: unknown;
  backTo: string;
  backLabel: string;
}) {
  if (
    error instanceof ApiError &&
    (error.status === 404 || error.status === 403)
  ) {
    return (
      <EmptyState
        title="Запись недоступна"
        description="Её нет или у вас нет к ней доступа."
        action={<Link to={backTo}>{backLabel}</Link>}
      />
    );
  }
  if (error) return <ErrorBanner error={error} />;
  if (isPending) return <Loading />;
  return null;
}

export type RecordTab = { id: string; label: string; content: ReactNode };

/**
 * Вкладки внутри карточки (не меняют адрес): профиль, защищённая «Оплата», история.
 * Вкладку без права просто не передают.
 */
export function RecordTabs({
  label,
  tabs,
  active,
  onChange,
}: {
  label: string;
  tabs: readonly RecordTab[];
  active: string;
  onChange: (id: string) => void;
}) {
  const current = tabs.find(({ id }) => id === active) ?? tabs[0];
  return (
    <>
      {tabs.length > 1 && (
        <div className="section-tabs" role="tablist" aria-label={label}>
          {tabs.map(({ id, label: tabLabel }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={id === current?.id}
              aria-controls={`panel-${id}`}
              className={`section-tab${id === current?.id ? ' active' : ''}`}
              onClick={() => {
                onChange(id);
              }}
            >
              {tabLabel}
            </button>
          ))}
        </div>
      )}
      {current && (
        <div
          role="tabpanel"
          id={`panel-${current.id}`}
          aria-labelledby={tabs.length > 1 ? `tab-${current.id}` : undefined}
        >
          {current.content}
        </div>
      )}
    </>
  );
}
