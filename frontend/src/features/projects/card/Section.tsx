import type { ReactNode } from 'react';

/** Блок карточки проекта с заголовком и действием справа. */
export function Section({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card-section" aria-labelledby={id}>
      <div className="card-section-head">
        <h3 id={id}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
