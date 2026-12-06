import type { RoleSummaryResponse } from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { LevelBadge, people } from './levels';

type RoleListProps = {
  roles: RoleSummaryResponse[];
  selectedId: string | null;
  /** Новая роль ещё не сохранена: в списке её нет, но выбрана она */
  draftName: string | null;
  onSelect: (id: string) => void;
  /** Нет — роли менять нельзя */
  onCreate?: () => void;
};

const GROUPS = [
  { title: 'Системные', pick: (role: RoleSummaryResponse) => role.isSystem },
  {
    title: 'Роли агентства',
    pick: (role: RoleSummaryResponse) => !role.isSystem && role.isActive,
  },
  {
    title: 'В архиве',
    pick: (role: RoleSummaryResponse) => !role.isSystem && !role.isActive,
  },
];

/** Список ролей: название, у скольких людей, уровень и метки. */
export function RoleList({
  roles,
  selectedId,
  draftName,
  onSelect,
  onCreate,
}: RoleListProps) {
  return (
    <section className="roles-list" aria-labelledby="roles-list-title">
      <div className="roles-list-head">
        <h3 id="roles-list-title">Все роли</h3>
        {onCreate && (
          <Button size="sm" icon="plus" onClick={onCreate}>
            Новая роль
          </Button>
        )}
      </div>
      {draftName !== null && (
        <button type="button" className="role-row" aria-current="true">
          <span className="role-row-text">
            <strong>{draftName}</strong>
            <small>Новая, не сохранена</small>
          </span>
        </button>
      )}
      {GROUPS.map(({ title, pick }) => {
        const group = roles.filter(pick);
        if (group.length === 0) return null;
        return (
          <div className="roles-group" key={title}>
            <h4>{title}</h4>
            {group.map((role) => (
              <button
                key={role.id}
                type="button"
                className="role-row"
                aria-current={
                  draftName === null && role.id === selectedId
                    ? 'true'
                    : undefined
                }
                onClick={() => {
                  onSelect(role.id);
                }}
              >
                <span className="role-row-text">
                  <strong>{role.name}</strong>
                  <small>
                    {role.holders > 0 ? people(role.holders) : 'Не назначена'}
                  </small>
                </span>
                <span className="role-row-badges">
                  {role.isSystem && (
                    <StatusBadge tone="info">Системная</StatusBadge>
                  )}
                  {!role.isActive && <StatusBadge>В архиве</StatusBadge>}
                  {!role.isSystem && <LevelBadge level={role.level} />}
                </span>
              </button>
            ))}
          </div>
        );
      })}
    </section>
  );
}
