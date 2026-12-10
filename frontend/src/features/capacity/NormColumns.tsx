import type { CapacityNormResponse } from '../../shared/api/schema';
import type { Column } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { OrNotSet, periodText, VersionBadge } from '../../shared/ui/Versions';
import { DirectionLabel } from '../references/DirectionLabel';
import type { EnumName } from '../references/ReferencesContext';
import { measureText, NormTarget, periodLabel, subjectText } from './format';

/** Колонки таблицы нормативов; date — день, на который считается статус версии. */
export function normColumns(
  label: (name: EnumName, code: string) => string,
  date: string | undefined,
): Column<CapacityNormResponse>[] {
  return [
    {
      key: 'subject',
      header: 'Специализация',
      render: (norm) => (
        <>
          {subjectText(norm)}
          {norm.level && (
            <div className="muted-line">
              {label('capacityLevel', norm.level)}
            </div>
          )}
        </>
      ),
    },
    {
      key: 'direction',
      header: 'Направление',
      render: ({ direction }) =>
        direction ? <DirectionLabel direction={direction} /> : 'Общий',
    },
    {
      key: 'measure',
      header: 'Показатель',
      render: (norm) => measureText(norm, label),
    },
    {
      key: 'context',
      header: 'Контекст и период',
      render: (norm) => (
        <>
          {label('capacityContext', norm.context)}
          <div className="muted-line">
            <OrNotSet value={periodLabel(norm, label)} />
          </div>
        </>
      ),
    },
    {
      key: 'target',
      header: 'Ориентир',
      align: 'end',
      render: (norm) => <NormTarget norm={norm} />,
    },
    {
      key: 'comment',
      header: 'Комментарий',
      render: ({ comment }) => <OrNotSet value={comment} />,
    },
    {
      key: 'period',
      header: 'Действует',
      render: (norm) => (
        <>
          {periodText(norm)}{' '}
          {norm.isActive ? (
            <VersionBadge period={norm} on={date} />
          ) : (
            <StatusBadge>Архив</StatusBadge>
          )}
        </>
      ),
    },
  ];
}
