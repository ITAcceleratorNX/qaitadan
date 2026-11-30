import type { Direction } from '../api/directories';
import type { RoleAssignment, RoleInfo } from '../api/users';
import { LEVEL_HINTS, useAccountLevels } from '../auth/accountLevels';
import { useAuth } from '../auth/AuthContext';

type RolePickerProps = {
  directions: Direction[];
  selected: RoleAssignment[];
  /** Роли, которые уже есть у пользователя */
  current?: RoleAssignment[];
  onChange: (roles: RoleAssignment[]) => void;
};

/** Выбор нескольких ролей и их направлений: права выбранных ролей объединяются. */
export function RolePicker({
  directions,
  selected,
  current = [],
  onChange,
}: RolePickerProps) {
  const { roles } = useAuth();
  const { canChangeRoles } = useAccountLevels();

  const find = (assignments: RoleAssignment[], code: string) =>
    assignments.find(({ role }) => role === code);

  /** SERVER и CLOSED здесь выдать нельзя: видны, только если роль уже есть */
  const visible = roles.filter(
    ({ code, level }) =>
      level === 'STANDARD' || level === 'MANAGEMENT' || find(current, code),
  );

  function isLocked({ level }: RoleInfo) {
    return level !== 'CLOSED' && !canChangeRoles(level);
  }

  function toggleRole({ code, needsDirections }: RoleInfo, checked: boolean) {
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
        const others = (assignment.directionIds ?? []).filter((d) => d !== id);
        return {
          ...assignment,
          directionIds: checked ? [...others, id] : others,
        };
      }),
    );
  }

  return (
    <fieldset className="role-picker">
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
                onChange={(e) => toggleRole(role, e.target.checked)}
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
                onToggle={(id, checked) =>
                  toggleDirection(role.code, id, checked)
                }
              />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

type DirectionChoiceProps = {
  roleName: string;
  directions: Direction[];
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
            onChange={(e) => onToggle(id, e.target.checked)}
          />
          {isActive ? name : `${name} (архив)`}
        </label>
      ))}
    </div>
  );
}
