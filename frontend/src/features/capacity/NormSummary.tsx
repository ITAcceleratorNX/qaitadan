import { Link } from 'react-router-dom';
import type { EmployeeResponse } from '../../shared/api/schema';
import { NotSet } from '../../shared/ui/Versions';
import { useReferences } from '../references/ReferencesContext';
import { measureText, NormTarget } from './format';
import { useApplicableNorms } from './useApplicableNorms';

/** Нормативы сотрудника на дату рядом с условиями оплаты; правят их на своей вкладке. */
export function NormSummary({
  employee,
  date,
  specializationId,
  directionId,
}: {
  employee: EmployeeResponse;
  date: string;
  /** Пусто — любая */
  specializationId: string;
  directionId: string;
}) {
  const { label } = useReferences();
  const { rows, blocked, error, isPending } = useApplicableNorms(
    employee,
    date,
  );
  // Нормативы здесь — справка: ошибку и причину подробно показывает их вкладка
  if (blocked || error || isPending) return null;
  const shown = rows.filter(
    (row) =>
      (!specializationId || row.specialization.id === specializationId) &&
      (!directionId || row.direction.id === directionId),
  );
  return (
    <div
      className="muted-line norm-summary"
      aria-label="Нормативы"
      role="group"
    >
      <Link to="?tab=norms">Нормативы</Link>: {shown.length === 0 && <NotSet />}
      {shown.map(({ key, specialization, direction, sample, norm }) => (
        <div key={key}>
          {specialization.name} · {direction.name}: {measureText(sample, label)}{' '}
          — {norm ? <NormTarget norm={norm} /> : <NotSet />}
        </div>
      ))}
    </div>
  );
}
