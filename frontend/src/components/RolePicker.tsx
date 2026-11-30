import type { RoleInfo } from '../api/users';

type RolePickerProps = {
  roles: RoleInfo[];
  selected: string[];
  onChange: (roles: string[]) => void;
};

/** Выбор нескольких ролей: права выбранных ролей объединяются. */
export function RolePicker({ roles, selected, onChange }: RolePickerProps) {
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
      {roles.map((role) => (
        <label key={role.code} className="role-option">
          <input
            type="checkbox"
            checked={selected.includes(role.code)}
            onChange={(e) => toggle(role.code, e.target.checked)}
          />
          <span>
            <strong>{role.nameRu}</strong>
            <small>{role.purpose}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
