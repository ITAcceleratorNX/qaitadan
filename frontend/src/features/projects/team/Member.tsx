import { addDays } from '../../../shared/lib/days';
import { formatDate } from '../../../shared/lib/format';
import { MemberAvatar } from '../../../shared/ui/MemberBadge';
import type { TeamRow } from '../teamApi';

/** `validTo` — первый день без участника, показываем последний день участия. */
export const memberPeriod = (row: TeamRow) =>
  row.validTo
    ? `${formatDate(row.validFrom)} — ${formatDate(addDays(row.validTo, -1))}`
    : `с ${formatDate(row.validFrom)}`;

/** Участник: имя, а роль и период — второй строкой вместо отдельных колонок. */
export function Member({ row }: { row: TeamRow }) {
  return (
    <div className="member-badge">
      <MemberAvatar fullName={row.employeeName} />
      <span className="member-meta">
        <strong>{row.employeeName}</strong>
        <small className="row-meta">
          <span>{row.roleName}</span>
          <span>{memberPeriod(row)}</span>
        </small>
      </span>
    </div>
  );
}
