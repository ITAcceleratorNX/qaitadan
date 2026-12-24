import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { signedMoney } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { FilterSelect } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Loading } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { ReportError } from '../adwave-report/ReportShell';
import {
  economicsApi,
  type Costs,
  type CostsFilter,
} from '../project-economics/api';
import { money } from '../project-economics/format';
import { ARTICLE, COMPONENT, Lines, type Line } from './CostLines';

const choices = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

/**
 * Из чего сложились расходы (ТЗ 3.4 §6): где возникло отклонение, суммы по месяцам работы
 * и сами начисления. Людей, ставки и оклады сервер отдаёт только с правом на основания.
 */
export function CostsBreakdown({
  periodId,
  projectId,
  version,
}: {
  periodId: string;
  projectId: string;
  /** Версия карточки: расшифровка другой версии сервером не отдаётся */
  version: string;
}) {
  const queryClient = useQueryClient();
  const [article, setArticle] = useState('');
  const [component, setComponent] = useState('');
  const filter = {
    version,
    ...(article && { article }),
    ...(component && { component }),
  } as CostsFilter;
  const list = usePagedQuery<Line, Costs>(
    [...economicsApi.key, 'costs', periodId, filter],
    (page, signal) => economicsApi.costs(periodId, filter, page, signal),
    { sensitive: true },
  );
  const first = list.error ? undefined : list.first;
  return (
    <section
      className="report-table is-compact"
      aria-label="Расшифровка расходов"
    >
      <ReportError
        error={list.error}
        onRefresh={() =>
          queryClient.invalidateQueries({ queryKey: economicsApi.key })
        }
      />
      {list.isPending && !list.error && <Loading />}
      {first && (
        <>
          {first.roles.length > 0 && (
            <>
              <h3>По ролям: где возникло отклонение</h3>
              <Roles roles={first.roles} />
            </>
          )}
          {first.components.length > 0 && (
            <>
              <h3>По видам расходов</h3>
              <Components rows={first.components} />
            </>
          )}
          <h3>По месяцам работы</h3>
          <Months months={first.byMonth} />
          {first.detailed ? (
            <>
              <h3>Начисления</h3>
              <div className="filter-bar">
                <FilterSelect
                  label="Статья"
                  any="Все статьи"
                  value={article}
                  onChange={setArticle}
                  options={choices(ARTICLE)}
                />
                <FilterSelect
                  label="Вид начисления"
                  any="Все виды"
                  value={component}
                  onChange={setComponent}
                  options={choices(COMPONENT)}
                />
                <span className="muted-line">
                  Вошло в расходы по отбору: {money(first.total)}
                </span>
              </div>
              <Lines
                lines={list.items}
                projectId={projectId}
                footer={
                  <LoadMore
                    shown={list.items.length}
                    total={list.total}
                    onClick={list.loadMore}
                  />
                }
              />
            </>
          ) : (
            <p className="hint">
              Начисления по сотрудникам видны с правом на основания начислений.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Roles({ roles }: { roles: Costs['roles'] }) {
  return (
    <DataTable
      label="Отклонение по ролям"
      rows={roles}
      rowKey={(r) => r.roleId ?? 'none'}
      empty={null}
      columns={[
        {
          key: 'role',
          header: 'Роль в проекте',
          render: (r) => r.roleName ?? 'Без роли',
        },
        {
          key: 'plan',
          header: 'План',
          align: 'end',
          render: (r) => (r.plan ? money(r.plan) : 'Нет плана'),
        },
        {
          key: 'fact',
          header: 'Расчётный факт',
          align: 'end',
          render: (r) => money(r.fact),
        },
        {
          key: 'deviation',
          header: 'Отклонение',
          align: 'end',
          render: (r) => (r.deviation ? signedMoney(r.deviation) : '—'),
        },
      ]}
    />
  );
}

function Components({ rows }: { rows: Costs['components'] }) {
  return (
    <DataTable
      label="Расходы по видам"
      rows={rows}
      rowKey={(r) => `${r.article}/${r.component}`}
      empty={null}
      columns={[
        {
          key: 'component',
          header: 'Вид начисления',
          render: (r) => (
            <>
              {COMPONENT[r.component]}
              <div className="muted-line">
                {ARTICLE[r.article]} · начислений: {r.count}
              </div>
            </>
          ),
        },
        {
          key: 'confirmed',
          header: 'Подтверждено',
          align: 'end',
          render: (r) => money(r.confirmed),
        },
        {
          key: 'preliminary',
          header: 'Предварительно',
          align: 'end',
          render: (r) => money(r.preliminary),
        },
        {
          key: 'amount',
          header: 'Всего',
          align: 'end',
          render: (r) => money(r.amount),
        },
      ]}
    />
  );
}

function Months({ months }: { months: Costs['byMonth'] }) {
  return (
    <DataTable
      label="Расходы по месяцам работы"
      rows={months}
      rowKey={(r) => r.month}
      empty={<p className="hint">Начислений за период ещё нет.</p>}
      columns={[
        {
          key: 'month',
          header: 'Месяц работы',
          render: (r) => formatMonth(r.month),
        },
        {
          key: 'fot',
          header: 'ФОТ',
          align: 'end',
          render: (r) => money(r.fot),
        },
        {
          key: 'contractors',
          header: 'Подряд',
          align: 'end',
          render: (r) => money(r.contractors),
        },
        {
          key: 'confirmed',
          header: 'Подтверждено',
          align: 'end',
          render: (r) => money(r.confirmed),
        },
        {
          key: 'preliminary',
          header: 'Предварительно',
          align: 'end',
          render: (r) => money(r.preliminary),
        },
      ]}
    />
  );
}
