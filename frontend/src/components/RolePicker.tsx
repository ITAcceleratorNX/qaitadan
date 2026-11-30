import type { RoleInfo } from '../api/users';
import { LEVEL_HINTS, useAccountLevels } from '../auth/accountLevels';
import { useAuth } from '../auth/AuthContext';

type RolePickerProps = {
  selected: string[];
  /** Роли, которые уже есть у пользователя */
  current?: string[];
  onChange: (roles: string[]) => void;
};

/** Выбор нескольких ролей: права выбранных ролей объединяются. */
export function RolePicker({
  selected,
  current = [],
  onChange,
}: RolePickerProps) {
  const { roles } = useAuth();
  const { canChangeRoles } = useAccountLevels();

  /** SERVER и CLOSED здесь выдать нельзя: видны, только если роль уже есть */
  const visible = roles.filter(
    ({ code, level }) =>
      level === 'STANDARD' || level === 'MANAGEMENT' || current.includes(code),
  );

  function isLocked({ level }: RoleInfo) {
    return level !== 'CLOSED' && !canChangeRoles(level);
  }

  function toggle(code: string, checked: boolean) {
    onChange(
      checked ? [...selected, code] : selected.filter((r) => r !== code),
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
        return (
          <label
            key={role.code}
            className={`role-option ${locked ? 'is-locked' : ''}`}
          >
            <input
              type="checkbox"
              checked={selected.includes(role.code)}
              disabled={locked}
              onChange={(e) => toggle(role.code, e.target.checked)}
            />
            <span>
              <strong>{role.nameRu}</strong>
              <small>{role.purpose}</small>
              {locked && <small>{LEVEL_HINTS[role.level]}</small>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
