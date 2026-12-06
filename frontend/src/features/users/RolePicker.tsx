import { useId } from 'react';
import type {
  DirectionResponse,
  RoleSummaryResponse,
} from '../../shared/api/schema';
import { LEVEL_HINTS, useAccountLevels } from '../auth/accountLevels';
import { useReferences } from '../references/ReferencesContext';
import type { RoleAssignment } from './api';
import { needsDirections } from './roles';

type Role = RoleSummaryResponse;

type RolePickerProps = {
  /** Роли из GET /roles */
  roles: Role[];
  selected: RoleAssignment[];
  /** Роли, которые уже есть у пользователя */
  current?: RoleAssignment[];
  onChange: (roles: RoleAssignment[]) => void;
  error?: string;
};

const find = (assignments: RoleAssignment[], roleId: string) =>
  assignments.find((assignment) => assignment.roleId === roleId);

/** Выбор нескольких ролей и их направлений: права выбранных ролей объединяются. */
export function RolePicker({
  roles,
  selected,
  current = [],
  onChange,
  error,
}: RolePickerProps) {
  const errorId = useId();
  const { directions } = useReferences();
  const { canChangeRoles } = useAccountLevels();

  /** Системную и архивную роль здесь не выдать: видны, только если роль уже есть */
  const visible = roles.filter(
    ({ id, isActive, level }) =>
      (isActive && level !== 'SERVER') || find(current, id),
  );

  function toggleRole(role: Role, checked: boolean) {
    const others = selected.filter(({ roleId }) => roleId !== role.id);
    // Вернули снятую роль — возвращаем и её прежние направления
    const directionIds =
      find(current, role.id)?.directionIds ??
      (needsDirections(role) ? [] : null);
    onChange(checked ? [...others, { roleId: role.id, directionIds }] : others);
  }

  function toggleDirection(roleId: string, id: string, checked: boolean) {
    onChange(
      selected.map((assignment) => {
        if (assignment.roleId !== roleId) return assignment;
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
        const locked = !canChangeRoles(role.level);
        const assignment = find(selected, role.id);
        return (
          <div key={role.id}>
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
                <strong>{role.name}</strong>
                {role.description && <small>{role.description}</small>}
                {!role.isActive && (
                  <small>В архиве: снять можно, выдать заново нельзя</small>
                )}
                {locked && <small>{LEVEL_HINTS[role.level]}</small>}
              </span>
            </label>
            {assignment && needsDirections(role) && (
              <DirectionChoice
                roleName={role.name}
                directions={directions}
                selected={assignment.directionIds ?? []}
                current={find(current, role.id)?.directionIds ?? []}
                disabled={locked}
                onToggle={(id, checked) => {
                  toggleDirection(role.id, id, checked);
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
