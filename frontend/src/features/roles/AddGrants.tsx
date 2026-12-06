import { useEffect, useId, useState } from 'react';
import type { AccessResourceResponse } from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import { newGrant, type Grant } from './grants';

type AddGrantsProps = {
  title: string;
  resources: AccessResourceResponse[];
  grants: Grant[];
  onChange: (grants: Grant[]) => void;
  onClose: () => void;
};

/** Выбор ресурсов раздела: отмеченный ресурс получает самый узкий уровень и область. */
export function AddGrants({
  title,
  resources,
  grants,
  onChange,
  onClose,
}: AddGrantsProps) {
  const titleId = useId();
  const [query, setQuery] = useState('');
  const found = resources.filter(({ name }) =>
    name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('keydown', close);
    };
  }, [onClose]);

  function toggle(resource: AccessResourceResponse, checked: boolean) {
    const others = grants.filter(
      ({ resource: code }) => code !== resource.code,
    );
    const added = newGrant(resource, others);
    onChange(checked && added ? [...grants, added] : others);
  }

  return (
    <div className="grant-popover" role="dialog" aria-labelledby={titleId}>
      <strong id={titleId}>{title}</strong>
      <input
        type="search"
        value={query}
        aria-label="Поиск прав"
        placeholder="Поиск"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- окно открыли, чтобы найти право
        autoFocus
        onChange={(event) => {
          setQuery(event.target.value);
        }}
      />
      <div className="grant-popover-list">
        {found.map((resource) => (
          <label key={resource.code} className="check-line">
            <input
              type="checkbox"
              checked={grants.some(
                ({ resource: code }) => code === resource.code,
              )}
              onChange={(event) => {
                toggle(resource, event.target.checked);
              }}
            />
            {resource.name}
          </label>
        ))}
        {found.length === 0 && <span className="hint">Ничего не найдено</span>}
      </div>
      <Button size="sm" onClick={onClose}>
        Готово
      </Button>
    </div>
  );
}
