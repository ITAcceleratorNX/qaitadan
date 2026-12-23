import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { EconomicsBreakdownResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import {
  formatDate,
  formatQuantity,
  signedMoney,
} from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { FilterSelect } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ProtectedError } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { COMPONENT, ZERO_REASON } from '../adwave-payroll/labels';
import { economicsApi } from './api';
import { money } from './format';

type Row = EconomicsBreakdownResponse['items'][number];
type Kind = 'PART' | 'SALARY' | 'ADJUSTMENT';
const KIND: Record<string, string> = {
  PART: 'Начисление по роли',
  SALARY: 'Доля оклада',
  ADJUSTMENT: 'Поправка',
};

/** Расшифровка ФОТ до сотрудника, роли, основания и месяца (ТЗ 2.6 §6). */
export function FotBreakdown({
  periodId,
  version,
}: {
  periodId: string;
  /** Меняется вместе с расчётом: расшифровка и показатели — одной версии */
  version: string;
}) {
  const [kind, setKind] = useState('');
  const list = usePagedQuery<Row, EconomicsBreakdownResponse>(
    [...economicsApi.key, 'breakdown', periodId, version, kind],
    (page, signal) =>
      economicsApi.breakdown(
        periodId,
        kind ? { kind: kind as Kind } : {},
        page,
        signal,
      ),
    { sensitive: true },
  );
  return (
    <section aria-label="Расшифровка ФОТ">
      <h3>Расшифровка ФОТ</h3>
      <div className="filter-bar">
        <FilterSelect
          label="Основание"
          any="Все основания"
          value={kind}
          onChange={setKind}
          options={Object.entries(KIND).map(([value, label]) => ({
            value,
            label,
          }))}
        />
        {list.first && !list.error && (
          <span className="muted-line">
            Итого по отбору: {money(list.first.total)}
          </span>
        )}
      </div>
      <ProtectedError error={list.error} />
      {!list.error && (
        <DataTable<Row>
          label="Расшифровка ФОТ"
          rows={list.items}
          rowKey={(r) =>
            [
              r.kind,
              r.month,
              r.employeeId,
              r.assignmentId,
              r.adjustment?.id,
            ].join('/')
          }
          loading={list.isPending}
          empty={<p className="hint">Начислений по отбору нет.</p>}
          columns={[
            {
              key: 'employee',
              header: 'Сотрудник',
              render: (r) => (
                <>
                  {r.employeeName}
                  <div className="muted-line">
                    {KIND[r.kind]}
                    {r.roleName && ` · ${r.roleName}`}
                  </div>
                </>
              ),
            },
            {
              key: 'basis',
              header: 'Основание',
              render: (r) => <Basis row={r} />,
            },
            {
              key: 'amount',
              header: 'Сумма',
              align: 'end',
              render: (r) => (
                <>
                  <strong>{money(r.amount)}</strong>
                  {r.before && r.delta && r.change !== 'SAME' && (
                    <div className="muted-line">
                      было {money(r.before)}, {signedMoney(r.delta)}
                    </div>
                  )}
                </>
              ),
            },
            {
              key: 'status',
              header: 'Статус',
              render: (r) =>
                r.change === 'REMOVED' ? (
                  <StatusBadge tone="neutral">Исключено</StatusBadge>
                ) : r.confirmed ? (
                  <StatusBadge tone="success">Подтверждено</StatusBadge>
                ) : (
                  <StatusBadge tone="info">Предварительно</StatusBadge>
                ),
            },
          ]}
          footer={
            <LoadMore
              shown={list.items.length}
              total={list.total}
              onClick={list.loadMore}
            />
          }
        />
      )}
    </section>
  );
}

function Basis({ row: r }: { row: Row }) {
  return (
    <div className="basis-cell">
      {formatMonth(r.month)}
      {r.from && r.to && (
        <div className="muted-line">
          {formatDate(r.from)} — {formatDate(r.to)}: {r.days} из {r.periodDays}{' '}
          раб. дней, доля {formatQuantity(r.sharePercent ?? '100')} %
          {r.rateGrade && ` · ставка ${r.rateGrade}`}
        </div>
      )}
      {r.salary && (
        <div className="muted-line">
          Оклад {money(r.salary.amount)} / норматив проектов{' '}
          {r.salary.plannedProjects}
        </div>
      )}
      {r.adjustment && (
        <div className="muted-line">
          {r.adjustment.kind === 'PENALTY' ? 'Штраф' : 'Поправка'}:{' '}
          {r.adjustment.reason}
        </div>
      )}
      {r.carriedFrom && (
        <div className="muted-line">
          Перенос:{' '}
          <Link
            to={`/finance/adwave-payroll?month=${r.carriedFrom.month}&tab=statements`}
          >
            исходная часть в ведомости за {formatMonth(r.carriedFrom.month)}
          </Link>
        </div>
      )}
      {r.components.length > 0 && (
        <details className="disclosure">
          <summary>Полный период: {money(r.fullAmount)}</summary>
          <ul className="plain-list">
            {r.components.map((c) => (
              <li key={c.code}>
                {COMPONENT[c.code] ?? c.code}:{' '}
                {c.amount ? money(c.amount) : 'не указано'}
                {c.zeroReason &&
                  ` — ${ZERO_REASON[c.zeroReason] ?? c.zeroReason}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
