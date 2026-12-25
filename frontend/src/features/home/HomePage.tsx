import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../shared/api/sensitive';
import {
  formatDate,
  formatMoney,
  formatQuantity,
  today,
} from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterBar } from '../../shared/ui/FilterBar';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { HomeFinance } from '../adwave-report/HomeFinance';
import { HomeConsolidated } from '../consolidated-report/HomeConsolidated';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import {
  OVERVIEW_KEY,
  analyticsApi,
  type BlockState,
  type Overview,
  type OverviewFilter,
} from './api';

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
/** «—» — показатель нельзя посчитать (нулевая база); это не ноль. */
const pct = (value: string | null) => (value === null ? '—' : `${value} %`);
const moneyOrNot = (value: string | null | undefined) =>
  value === null || value === undefined ? 'Не рассчитано' : formatMoney(value);

function Kpi({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}

/** Блок обзора: «Нет доступа» и «Нет данных» — разные состояния, не ноль (§5.1). */
function Block<T>({
  title,
  block,
  children,
}: {
  title: string;
  block: { state: BlockState; data?: T | null };
  children: (data: T) => ReactNode;
}) {
  if (block.state === 'NO_ACCESS') return null;
  return (
    <section className="overview-block" aria-label={title}>
      <h2>{title}</h2>
      {block.state === 'NO_DATA' || !block.data ? (
        <EmptyState
          title="Нет данных"
          description="В выбранном периоде и вашей области доступа записей нет."
        />
      ) : (
        children(block.data)
      )}
    </section>
  );
}

/**
 * Главная: управленческий обзор (ТЗ «Пролонгация и аналитика» §5). Сервер считает
 * каждый блок только в области прав пользователя; закрытые блоки не показываются.
 */
export default function HomePage() {
  const { can } = useAuth();
  const { directionId, directions } = useReferences();
  const [from, setFrom] = useState(monthStart(today()));
  const [to, setTo] = useState(today());
  const filter: OverviewFilter = { from, to, directionId };
  const overview = useQuery({
    ...SENSITIVE,
    queryKey: [...OVERVIEW_KEY, filter],
    queryFn: ({ signal }) => analyticsApi.overview(filter, signal),
    enabled: can('analytics.read') && from <= to,
    placeholderData: keepPreviousData,
  });
  if (!can('analytics.read'))
    return (
      <EmptyState
        title="Добро пожаловать"
        description="Управленческий обзор доступен руководству и ответственным за проекты. Разделы — в меню слева."
      />
    );
  const data = overview.data;
  // У AdWave своя экономика по фактическим начислениям: плановый блок её не заменяет
  const adwave = directions.some((d) => d.id === directionId && d.adwavePay);
  // Направление не выбрано — итоги всех доступных (ТЗ 4.1)
  const finance =
    can('project.finance.read') &&
    (adwave ? (
      <HomeFinance from={from} to={to} />
    ) : (
      !directionId && <HomeConsolidated from={from} to={to} />
    ));
  return (
    <div>
      <FilterBar>
        <span className="field-inline">
          С
          <DateInput
            label="Период с"
            value={from}
            max={to}
            onValueChange={(value) => {
              if (value) setFrom(value);
            }}
          />
        </span>
        <span className="field-inline">
          по
          <DateInput
            label="Период по"
            value={to}
            min={from}
            onValueChange={(value) => {
              if (value) setTo(value);
            }}
          />
        </span>
      </FilterBar>
      <ErrorBanner error={overview.error} />
      {overview.isPending && <Loading />}
      {data && (
        <OverviewBlocks
          data={data}
          finance={finance}
          accrualsLink={adwave && can('accrual.basis.read')}
        />
      )}
    </div>
  );
}

function OverviewBlocks({
  data,
  finance,
  accrualsLink,
}: {
  data: Overview;
  /** Блок фактических итогов вместо общего планового */
  finance: ReactNode;
  accrualsLink: boolean;
}) {
  return (
    <>
      <p className="muted-line">
        События — за {formatDate(data.from)} — {formatDate(data.to)}; текущие
        состояния — на {formatDate(data.asOf)}.
      </p>
      <Block title="Пролонгация" block={data.prolongation}>
        {(p) => (
          <>
            <div className="kpi-grid">
              <Kpi
                label="Доля продлений"
                value={pct(p.ratePct)}
                note="продлённые / с итогом; ожидающие не учитываются"
              />
              <Kpi label="Продлено" value={p.extended} />
              <Kpi label="Не продлено" value={p.notExtended} />
              <Kpi label="Предстоящие" value={p.upcoming} />
              <Kpi
                label="Просрочено"
                value={p.overdue}
                note="дата прошла, итога нет"
              />
            </div>
            {p.reasons.length > 0 && (
              <p>
                Причины непродления:{' '}
                {p.reasons.map((r) => `${r.name} — ${r.count}`).join('; ')}
              </p>
            )}
            <Link to="/projects/prolongation">Реестр пролонгаций</Link>
          </>
        )}
      </Block>
      <Block title="Продажи" block={data.sales}>
        {(s) => (
          <>
            <div className="kpi-grid">
              <Kpi label="Новые сделки" value={s.newDeals} />
              <Kpi label="Отказы" value={s.lostDeals} />
              {s.signedContracts && (
                <>
                  <Kpi
                    label="Подписано договоров"
                    value={s.signedContracts.count}
                  />
                  <Kpi
                    label="Сумма подписанных"
                    value={moneyOrNot(s.signedContracts.amountKzt)}
                    note={
                      s.signedContracts.withoutRate > 0
                        ? `без курса: ${s.signedContracts.withoutRate}`
                        : 'договорная сумма, не выручка по оплатам'
                    }
                  />
                </>
              )}
            </div>
            {s.byStage.length > 0 && (
              <p>
                Открытые сделки по стадиям:{' '}
                {s.byStage.map((st) => `${st.name} — ${st.count}`).join('; ')}
              </p>
            )}
            {s.lostReasons.length > 0 && (
              <p>
                Причины отказов:{' '}
                {s.lostReasons.map((r) => `${r.name} — ${r.count}`).join('; ')}
              </p>
            )}
          </>
        )}
      </Block>
      <Block title="Проекты" block={data.projects}>
        {(p) => (
          <>
            <div className="kpi-grid">
              <Kpi label="Действующие проекты" value={p.active} />
              {p.byDirection.map((d) => (
                <Kpi key={d.key} label={d.name} value={d.count} />
              ))}
            </div>
            <DataTable
              label="Действующие проекты"
              empty={<EmptyState title="Действующих проектов нет" />}
              rows={p.items}
              rowKey={(row) => row.projectId}
              columns={[
                {
                  key: 'name',
                  header: 'Проект',
                  render: (row) => (
                    <Link to={`/projects/list/${row.projectId}`}>
                      {row.name}
                    </Link>
                  ),
                },
                {
                  key: 'direction',
                  header: 'Направление',
                  render: (row) => row.directionName,
                },
                {
                  key: 'responsible',
                  header: 'Ответственный',
                  render: (row) => row.responsibleName ?? '—',
                },
                {
                  key: 'team',
                  header: 'Команда',
                  render: (row) => row.teamSize,
                },
                {
                  key: 'due',
                  header: 'Пролонгация',
                  render: (row) =>
                    row.prolongationDueOn
                      ? formatDate(row.prolongationDueOn)
                      : '—',
                },
                ...(p.items.some((row) => 'amountKzt' in row)
                  ? [
                      {
                        key: 'amount',
                        header: 'Сумма, ₸',
                        render: (row: (typeof p.items)[number]) =>
                          'amountKzt' in row ? moneyOrNot(row.amountKzt) : '—',
                      },
                    ]
                  : []),
              ]}
            />
          </>
        )}
      </Block>
      <Block title="Команда и выполнение" block={data.team}>
        {(team) => (
          <>
            <div className="kpi-grid">
              <Kpi label="Активные назначения" value={team.activeAssignments} />
              <Kpi
                label="Сотрудников в проектах"
                value={team.employees.length}
              />
            </div>
            <DataTable
              label="План и факт по единицам"
              empty={
                <EmptyState
                  title="Нет объёмов за период"
                  description="План и факт считаются по позициям с единицей работ."
                />
              }
              rows={team.planFact}
              rowKey={(row) => `${row.periodId}-${row.item}`}
              columns={[
                {
                  key: 'project',
                  header: 'Проект и период',
                  render: (row) => (
                    <>
                      {row.projectName}
                      <div className="muted-line">
                        {formatDate(row.periodStartsOn)} —{' '}
                        {formatDate(row.periodEndsOn)}
                      </div>
                    </>
                  ),
                },
                {
                  key: 'item',
                  header: 'Позиция · единица',
                  render: (row) => `${row.item} · ${row.workUnitName}`,
                },
                {
                  key: 'plan',
                  header: 'План',
                  render: (row) =>
                    row.planned === null ? '—' : formatQuantity(row.planned),
                },
                {
                  key: 'personal',
                  header: 'Персональный план',
                  render: (row) =>
                    row.personalPlan === null
                      ? '—'
                      : formatQuantity(row.personalPlan),
                },
                {
                  key: 'accepted',
                  header: 'Принято',
                  render: (row) => formatQuantity(row.accepted),
                },
                {
                  key: 'remaining',
                  header: 'Остаток',
                  render: (row) =>
                    row.remaining === null
                      ? '—'
                      : formatQuantity(row.remaining),
                },
                {
                  key: 'percent',
                  header: 'Выполнение',
                  render: (row) => pct(row.percent),
                },
              ]}
            />
          </>
        )}
      </Block>
      {finance || (
        <Block title="Финансы" block={data.finance}>
          {(f) => (
            <>
              <div className="kpi-grid">
                {f.accruals && (
                  <>
                    <Kpi
                      label="Начисления подтверждённые"
                      value={formatMoney(f.accruals.confirmedKzt)}
                      note="утверждённые и выплаченные"
                    />
                    <Kpi
                      label="Начисления предварительные"
                      value={formatMoney(f.accruals.preliminaryKzt)}
                      note="черновики"
                    />
                  </>
                )}
                {f.economics && (
                  <>
                    <Kpi
                      label="Плановая выручка"
                      value={formatMoney(f.economics.plannedRevenue)}
                      note={`расчётов: ${f.economics.calculated} из ${f.economics.periods}`}
                    />
                    <Kpi
                      label="Плановая себестоимость"
                      value={formatMoney(f.economics.costTotal)}
                    />
                    <Kpi
                      label="Маржа"
                      value={formatMoney(f.economics.margin)}
                    />
                    <Kpi
                      label="Взвешенная маржинальность"
                      value={
                        f.economics.weightedMarginPct === null
                          ? 'Не рассчитано'
                          : pct(f.economics.weightedMarginPct)
                      }
                      note={
                        f.economics.weightedMarginPct === null
                          ? 'не у всех периодов есть расчёт экономики'
                          : undefined
                      }
                    />
                  </>
                )}
              </div>
              {accrualsLink && (
                <Link to="/finance/adwave-report?tab=accruals">Подробнее</Link>
              )}
            </>
          )}
        </Block>
      )}
    </>
  );
}
