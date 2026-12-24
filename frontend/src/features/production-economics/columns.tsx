import { Link } from 'react-router-dom';
import { compare } from '../../shared/lib/decimal';
import { formatDate } from '../../shared/lib/format';
import type { Column } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { financeLink } from '../adwave-report/links';
import { money } from '../project-economics/format';
import type { Row } from './api';
import { metricDelta, metricValue, Reasons } from './format';

/** Колонки отчёта Production; open — «Из чего сложилось». */
export const columns = (open: (periodId: string) => void): Column<Row>[] => {
  const amount = (
    key: 'check' | 'fot' | 'contractors' | 'cost' | 'margin',
    header: string,
  ): Column<Row> => ({
    key,
    header,
    align: 'end',
    sortable: true,
    render: (r) => {
      const value = r.fact[key];
      if (!value) return <span className="muted-line">Не рассчитано</span>;
      return key === 'margin' && compare(value, '0') < 0 ? (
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
              open(r.projectPeriodId);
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
    amount('contractors', 'Подряд'),
    amount('cost', 'Себестоимость'),
    amount('margin', 'Маржа'),
    {
      key: 'marginPct',
      header: 'Маржа, %',
      align: 'end',
      sortable: true,
      render: (r) => metricValue('marginPct', r.fact.marginPct),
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
      render: (r) =>
        r.complete ? (
          <StatusBadge tone="success">Полные</StatusBadge>
        ) : (
          <>
            <StatusBadge tone="warning">Не хватает данных</StatusBadge>
            <Reasons reasons={r.reasons} brief />
          </>
        ),
    },
  ];
};
