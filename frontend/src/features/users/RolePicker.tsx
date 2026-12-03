import { useId } from 'react';
import type {
  DirectionResponse,
  RoleInfoResponse,
} from '../../shared/api/schema';
import { LEVEL_HINTS, useAccountLevels } from '../auth/accountLevels';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import type { RoleAssignment } from './api';

type RolePickerProps = {
  selected: RoleAssignment[];
  /** Роли, которые уже есть у пользователя */
  current?: RoleAssignment[];
  onChange: (roles: RoleAssignment[]) => void;
  error?: string;
};

const find = (assignments: RoleAssignment[], code: string) =>
  assignments.find(({ role }) => role === code);

/** Выбор нескольких ролей и их направлений: права выбранных ролей объединяются. */
export function RolePicker({
  selected,
  current = [],
  onChange,
  error,
}: RolePickerProps) {
  const errorId = useId();
  const { roles } = useAuth();
  const { directions } = useReferences();
  const { canChangeRoles } = useAccountLevels();

  /** SERVER и CLOSED здесь выдать нельзя: видны, только если роль уже есть */
  const visible = roles.filter(
    ({ code, level }) =>
      level === 'STANDARD' || level === 'MANAGEMENT' || find(current, code),
  );

  function isLocked({ level }: RoleInfoResponse) {
    return level !== 'CLOSED' && !canChangeRoles(level);
  }

  function toggleRole(
    { code, needsDirections }: RoleInfoResponse,
    checked: boolean,
  ) {
    const others = selected.filter(({ role }) => role !== code);
    // Вернули снятую роль — возвращаем и её прежние направления
    const directionIds =
      find(current, code)?.directionIds ?? (needsDirections ? [] : null);
    onChange(checked ? [...others, { role: code, directionIds }] : others);
  }

  function toggleDirection(code: string, id: string, checked: boolean) {
    onChange(
      selected.map((assignment) => {
        if (assignment.role !== code) return assignment;
        const others = (assignment.directionIds ?? []).filter(
          (directionId) => directionId !== id,
        );
        return {
          ...assignment,
          directionIds: checked ? [...others, id] : others,
        };
      }),
    );
  }

  return (
    <fieldset
      className="role-picker"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? errorId : undefined}
    >
      <legend>Роли *</legend>
      {roles.length === 0 && (
        <p className="hint">Список ролей не загрузился. Обновите страницу.</p>
      )}
      {visible.map((role) => {
        const locked = isLocked(role);
        const assignment = find(selected, role.code);
        return (
          <div key={role.code}>
            <label className={`role-option ${locked ? 'is-locked' : ''}`}>
              <input
                type="checkbox"
                checked={assignment !== undefined}
                disabled={locked}
                onChange={(event) => {
                  toggleRole(role, event.target.checked);
                }}
              />
              <span>
                <strong>{role.nameRu}</strong>
                <small>{role.purpose}</small>
                {locked && <small>{LEVEL_HINTS[role.level]}</small>}
              </span>
            </label>
            {assignment && role.needsDirections && (
              <DirectionChoice
                roleName={role.nameRu}
                directions={directions}
                selected={assignment.directionIds ?? []}
                current={find(current, role.code)?.directionIds ?? []}
                disabled={locked}
                onToggle={(id, checked) => {
                  toggleDirection(role.code, id, checked);
                }}
              />
            )}
          </div>
        );
      })}
      {error && (
        <div className="field-error" id={errorId} role="alert">
          {error}
        </div>
      )}
    </fieldset>
  );
}

type DirectionChoiceProps = {
  roleName: string;
  directions: DirectionResponse[];
  selected: string[];
  /** Направления, которые уже есть у роли */
  current: string[];
  disabled: boolean;
  onToggle: (id: string, checked: boolean) => void;
};

function DirectionChoice({
  roleName,
  directions,
  selected,
  current,
  disabled,
  onToggle,
}: DirectionChoiceProps) {
  /** Архивное направление можно только снять */
  const visible = directions.filter(
    ({ id, isActive }) => isActive || current.includes(id),
  );
  return (
    <div
      className="direction-choice"
      role="group"
      aria-label={`Направления роли «${roleName}»`}
    >
      {visible.length === 0 && (
        <small>Направления не загрузились. Обновите страницу.</small>
      )}
      {visible.map(({ id, name, isActive }) => (
        <label key={id}>
          <input
            type="checkbox"
            checked={selected.includes(id)}
            disabled={disabled}
            onChange={(event) => {
              onToggle(id, event.target.checked);
            }}
          />
          {isActive ? name : `${name} (архив)`}
        </label>
      ))}
    </div>
  );
}
