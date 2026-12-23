import { Link } from 'react-router-dom';
import { compare } from '../../shared/lib/decimal';
import { formatDate } from '../../shared/lib/format';
import type { Column } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { money } from '../project-economics/format';
import type { ProjectRow } from './api';
import { metricDelta, percent2, Reasons } from './format';
import { financeLink } from './links';

/** Колонки «Экономики проектов»; open — окно «Из чего сложилось». */
export const projectColumns = (
  open: (row: ProjectRow) => void,
): Column<ProjectRow>[] => {
  const amount = (
    key: 'check' | 'fot' | 'cost' | 'margin',
    header: string,
  ): Column<ProjectRow> => ({
    key,
    header,
    align: 'end',
    sortable: true,
    render: (r) => {
      const value = r.fact[key];
      return key === 'margin' && value && compare(value, '0') < 0 ? (
        <span className="text-danger">{money(value)}</span>
      ) : (
        money(value)
      );
    },
  });
  return [
    {
      key: 'project',
      header: 'Проект',
      sortable: true,
      render: (r) => (
        <>
          <Link to={financeLink(r)}>{r.projectName}</Link>
          <div className="muted-line">
            {r.responsible?.name ?? 'Ответственный не назначен'}
          </div>
          <button
            type="button"
            className="link-button"
            aria-label={`Из чего сложилось: ${r.projectName}, ${formatDate(r.startsOn)}`}
            onClick={() => {
              open(r);
            }}
          >
            Из чего сложилось
          </button>
        </>
      ),
    },
    {
      key: 'startsOn',
      header: 'Период',
      sortable: true,
      render: (r) => (
        <>
          <span className="nowrap">{formatDate(r.startsOn)} —</span>{' '}
          <span className="nowrap">{formatDate(r.endsOn)}</span>
        </>
      ),
    },
    amount('check', 'Чек'),
    amount('fot', 'ФОТ'),
    amount('cost', 'Себестоимость'),
    amount('margin', 'Маржа'),
    {
      key: 'marginPct',
      header: 'Маржа, %',
      align: 'end',
      sortable: true,
      render: (r) => percent2(r.fact.marginPct),
    },
    {
      key: 'marginDeviation',
      header: 'К плану',
      align: 'end',
      sortable: true,
      render: (r) =>
        r.plan ? metricDelta('margin', r.deviation?.margin) : 'Нет плана',
    },
    {
      key: 'data',
      header: 'Данные',
      render: (r) => (
        <>
          {r.complete ? (
            <StatusBadge tone="success">Полные</StatusBadge>
          ) : (
            <StatusBadge tone="warning">Требует уточнения</StatusBadge>
          )}
          {!r.complete && <Reasons reasons={r.reasons} brief />}
        </>
      ),
    },
  ];
};
