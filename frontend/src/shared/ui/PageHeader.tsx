import type { ReactNode } from 'react';

/**
 * Начало рабочей области: заголовок страницы, её назначение и действия.
 * Поиск, фильтры и кнопки списка страница добавляет сама через FilterBar.
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  /** Заголовок вкладки; у раздела без вкладок его роль играет название в шапке */
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  if (!title && !description && !actions) return null;
  return (
    <div className="page-header">
      <div>
        {title && <h2>{title}</h2>}
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </div>
  );
}
