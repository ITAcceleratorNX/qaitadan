import { compare, movePoint, sum } from '../../../shared/lib/decimal';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { grades } from '../../finance/adwave/model';
import {
  rateReason,
  rateSource,
  rateStatus,
  type Rate,
} from '../../finance/adwave/rates';
import type { TeamRow } from '../teamApi';

/** Свободная доля роли на сегодня: 100 минус доли действующих участников. */
function freeShare(members: TeamRow[], roleId: string) {
  const used = members
    .filter((r) => r.projectRoleId === roleId)
    .map((r) => `-${r.sharePercent}`);
  return movePoint(sum(['100', ...used]), 0);
}

/** Роли со свободной долей; когда всё распределено, строки нет. */
export function FreeShares({ members }: { members: TeamRow[] }) {
  const roles = [...new Map(members.map((r) => [r.projectRoleId, r])).values()]
    .map((r) => ({ ...r, free: freeShare(members, r.projectRoleId) }))
    .filter(({ free }) => compare(free, '0') > 0);
  if (roles.length === 0) return null;
  return (
    <p className="muted-line">
      {roles.map((r) => (
        <span key={r.projectRoleId} className="free-share">
          {r.roleName}: свободно {r.free} %
        </span>
      ))}
    </p>
  );
}

/** Статус ставки назначения: закреплена (источник, грейд ставки) или что уточнить. */
export function RateCell({ rate }: { rate?: Rate }) {
  if (!rate) return <span className="muted-line">—</span>;
  if (rate.status === 'FIXED') {
    // Источник и грейд ставки — по наведению: в строке достаточно, что условия есть
    const details = [
      rate.source && rateSource[rate.source],
      rate.rateGrade && `ставка ${grades[rate.rateGrade]}`,
      rate.source === 'TRANSFER' &&
        rate.employeeGrade &&
        rate.employeeGrade !== rate.rateGrade &&
        `грейд исполнителя ${grades[rate.employeeGrade]}`,
    ].filter(Boolean);
    return (
      <span title={details.join(' · ') || undefined}>
        <StatusBadge tone="success">{rateStatus.FIXED}</StatusBadge>
        {rate.missing.length > 0 && (
          <div className="muted-line">
            Требуют уточнения: {rate.missing.length}
          </div>
        )}
      </span>
    );
  }
  return (
    <>
      <StatusBadge tone="warning">{rateStatus.NEEDS_CLARIFICATION}</StatusBadge>
      {rate.reason && (
        <div className="muted-line">{rateReason[rate.reason]}</div>
      )}
    </>
  );
}
