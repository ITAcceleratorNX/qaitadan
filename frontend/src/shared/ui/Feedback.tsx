import type { CSSProperties, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type Tone = 'success' | 'neutral' | 'warning' | 'danger' | 'info';

/** Статус записи: «Активен», «Архив», «Действуют». Цвет — по смыслу, текст обязателен. */
export function StatusBadge({
  tone = 'neutral',
  children,
}: {
  tone?: Tone;
  children: ReactNode;
}) {
  return <span className={`status-badge tone-${tone}`}>{children}</span>;
}

/**
 * Метка направления. Цвет — из справочника направлений; без него метка серая.
 * Запись без направления относится ко всем: так и подписываем.
 */
export function DirectionTag({
  name,
  color,
}: {
  name: string;
  color?: string | undefined;
}) {
  const style = color ? ({ '--tag-color': color } as CSSProperties) : {};
  return (
    <span className="direction-tag" style={style}>
      {name}
    </span>
  );
}

/** Пустой список или раздел: что случилось и что можно сделать. */
export function EmptyState({
  title,
  description,
  action,
  icon = 'inbox',
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: IconName;
}) {
  return (
    <div className="empty-state">
      <Icon name={icon} />
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
