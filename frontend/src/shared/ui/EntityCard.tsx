import type { ReactNode } from 'react';

/**
 * Карточка записи: заголовок, метки направления и статуса, основные данные, действия.
 * Подходит для канбана и для списков карточками.
 */
export function EntityCard({
  title,
  direction,
  status,
  archived = false,
  children,
  footer,
  actions,
}: {
  title: string;
  /** DirectionTag или подпись направления */
  direction?: ReactNode;
  /** StatusBadge */
  status?: ReactNode;
  archived?: boolean;
  /** Строки CardRow и другие данные */
  children?: ReactNode;
  /** Под чертой: ответственный, участники */
  footer?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <article className={`entity-card${archived ? ' is-archived' : ''}`}>
      <div className="entity-card-head">
        <h4 className="entity-card-title">{title}</h4>
        {direction}
        {status}
      </div>
      {children && <div className="entity-card-body">{children}</div>}
      {footer && <div className="entity-card-footer">{footer}</div>}
      {actions && <div className="entity-card-actions">{actions}</div>}
    </article>
  );
}

/** Строка «подпись — значение» внутри карточки. */
export function CardRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="entity-card-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
