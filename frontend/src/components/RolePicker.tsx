import type { RoleInfo } from '../api/users';

type RolePickerProps = {
  roles: RoleInfo[];
  selected: string[];
  /** Можно ли выдавать роли с доступом к деньгам */
  canGrantPrivileged: boolean;
  onChange: (roles: string[]) => void;
};

/** Выбор нескольких ролей: права выбранных ролей объединяются. */
export function RolePicker({
  roles,
  selected,
  canGrantPrivileged,
  onChange,
}: RolePickerProps) {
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
      {roles.map((role) => {
        const locked = role.privileged && !canGrantPrivileged;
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
              {locked && (
                <small>Выдаёт только CEO или операционный директор</small>
              )}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
