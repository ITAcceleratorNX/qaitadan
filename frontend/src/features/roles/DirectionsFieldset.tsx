import type { CSSProperties } from 'react';
import type { RoleDirectionMode } from '../../shared/api/schema';
import { useReferences } from '../references/ReferencesContext';
import type { Catalog } from './grants';

const MODE_HINTS: Record<RoleDirectionMode, string> = {
  ALL: 'Роль действует во всех направлениях, в том числе в новых.',
  ON_ASSIGNMENT: 'Направления выбирают, когда роль выдают человеку.',
  FIXED: 'Роль всегда действует только в отмеченных направлениях.',
};

type DirectionsFieldsetProps = {
  catalog: Catalog;
  mode: RoleDirectionMode;
  directionIds: string[];
  /** Направления, которые уже есть у роли: архивное можно только снять */
  savedIds: string[];
  readOnly: boolean;
  /** У роли есть пользователи: режим направлений у неё не меняется */
  modeLocked: boolean;
  error?: string;
  onMode: (mode: RoleDirectionMode) => void;
  onDirections: (ids: string[]) => void;
};

/** «Доступ к направлениям»: где действует роль. */
export function DirectionsFieldset({
  catalog,
  mode,
  directionIds,
  savedIds,
  readOnly,
  modeLocked,
  error,
  onMode,
  onDirections,
}: DirectionsFieldsetProps) {
  const { directions } = useReferences();
  const visible = directions.filter(
    ({ id, isActive }) => isActive || savedIds.includes(id),
  );

  return (
    <fieldset className="role-directions">
      <legend>Доступ к направлениям</legend>
      {catalog.directionModes.map(({ code, name }) => (
        <label key={code} className="role-mode">
          <input
            type="radio"
            name="direction-mode"
            checked={mode === code}
            disabled={readOnly || modeLocked}
            onChange={() => {
              onMode(code);
            }}
          />
          {name}
          <small>{MODE_HINTS[code]}</small>
        </label>
      ))}
      {modeLocked && !readOnly && (
        <p className="hint">
          У роли есть пользователи: режим направлений не меняется. Чтобы сменить
          его, создайте новую роль.
        </p>
      )}
      {mode === 'FIXED' && (
        <div
          className="role-direction-chips"
          role="group"
          aria-label="Направления роли"
        >
          {visible.map(({ id, name, color, isActive }) => {
            const on = directionIds.includes(id);
            return (
              <button
                key={id}
                type="button"
                className="chip-toggle"
                aria-pressed={on}
                disabled={readOnly}
                style={{ '--tag-color': color } as CSSProperties}
                onClick={() => {
                  onDirections(
                    on
                      ? directionIds.filter((other) => other !== id)
                      : [...directionIds, id],
                  );
                }}
              >
                {isActive ? name : `${name} (архив)`}
              </button>
            );
          })}
        </div>
      )}
      {error && (
        <div className="field-error" role="alert">
          {error}
        </div>
      )}
    </fieldset>
  );
}
