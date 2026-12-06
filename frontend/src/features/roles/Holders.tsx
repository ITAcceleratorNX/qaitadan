import { useQuery } from '@tanstack/react-query';
import type { RoleResponse } from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import { useAuth } from '../auth/AuthContext';
import { holdersQuery } from './api';
import { people } from './levels';

/** Сколько имён показать в строке: остальные — числом. */
const SHOWN = 5;

/**
 * «Назначена»: у кого роль. Имена видит тот, кто управляет учётными записями,
 * остальным — только число.
 */
export function Holders({
  role,
  onAssign,
}: {
  role: RoleResponse;
  onAssign?: () => void;
}) {
  const { can } = useAuth();
  const { data: holders } = useQuery({
    ...holdersQuery(role.id),
    enabled: can('users.manage') && role.holders > 0,
  });
  const names = (holders ?? []).map(({ fullName, isActive }) =>
    isActive ? fullName : `${fullName} (отключён)`,
  );
  const rest = names.length - SHOWN;

  return (
    <div className="role-holders">
      <p>
        <strong>Назначена:</strong>{' '}
        {role.holders === 0 ? 'никому' : people(role.holders)}
        {names.length > 0 && (
          <>
            {' — '}
            {names.slice(0, SHOWN).join(', ')}
            {rest > 0 && ` и ещё ${rest}`}
          </>
        )}
      </p>
      {onAssign && (
        <Button size="sm" variant="secondary" icon="plus" onClick={onAssign}>
          Выдать роль человеку
        </Button>
      )}
    </div>
  );
}
