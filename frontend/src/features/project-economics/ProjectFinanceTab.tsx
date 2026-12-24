import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { fetchAll } from '../../shared/api/page';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate, formatDateTime } from '../../shared/lib/format';
import { EmptyState } from '../../shared/ui/Feedback';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { Detail, formatMonth } from '../accruals/format';
import { Freshness } from '../adwave-payroll/Freshness';
import { issueLabel } from '../adwave-payroll/labels';
import { useAuth } from '../auth/AuthContext';
import { ProductionEconomics } from '../production-economics/ProductionEconomics';
import { economicsApi, type Economics } from './api';
import { FotBreakdown } from './FotBreakdown';
import { ActualState, FIX, money, NOT_CALCULATED } from './format';
import { PlanFactTable } from './PlanFactTable';

/** Проект → Финансы (ТЗ 2.6 §6, 3.4 §6): план и расчётный факт договорного периода. */
export function ProjectFinanceTab({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const periods = useQuery({
    ...SENSITIVE,
    queryKey: [...economicsApi.key, 'project', projectId],
    queryFn: ({ signal }) =>
      fetchAll((page) => economicsApi.list({ projectId }, page, signal)),
  });
  const wanted = params.get('period');
  const selected =
    periods.data?.find((p) => p.projectPeriodId === wanted) ??
    periods.data?.[0];
  const id = selected?.projectPeriodId;
  const detail = useQuery({
    ...SENSITIVE,
    queryKey: [...economicsApi.key, 'detail', id],
    queryFn: ({ signal }) => economicsApi.get(id ?? '', signal),
    enabled: Boolean(id),
    refetchInterval: (query) =>
      query.state.data?.adwave?.freshness === 'UPDATING' ? 2_000 : false,
  });
  if (periods.error) return <ProtectedError error={periods.error} />;
  if (periods.isPending) return <Loading />;
  if (!selected) return <EmptyState title="Договорных периодов нет" />;
  const economics = detail.data;
  return (
    <div>
      <div className="finance-period">
        <Select
          aria-label="Договорный период"
          value={selected.projectPeriodId}
          onChange={(period) => {
            setParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.set('period', period);
                return next;
              },
              { replace: true },
            );
          }}
          options={periods.data.map((p) => ({
            value: p.projectPeriodId,
            label: `Период ${String(p.seqNo)}: ${formatDate(p.startsOn)} — ${formatDate(p.endsOn)}`,
          }))}
        />
      </div>
      <ProtectedError error={detail.error} />
      {detail.isPending && <Loading />}
      {economics?.production && !detail.error && (
        <ProductionEconomics
          key={economics.projectPeriodId}
          economics={economics}
          production={economics.production}
        />
      )}
      {economics && !economics.production && !detail.error && (
        <>
          <Summary economics={economics} />
          <PlanFactTable economics={economics} />
          {!economics.plan && (
            <p className="hint">Плана периода нет: отклонения не считаются.</p>
          )}
          <p className="hint">
            Расчётная модель за весь договорный период, а не бухгалтерская
            прибыль. План при перерасчёте зарплаты не меняется.
          </p>
          {can('accrual.basis.read') && (
            <FotBreakdown
              key={economics.projectPeriodId}
              periodId={economics.projectPeriodId}
              version={(economics.adwave?.runs ?? [])
                .map((r) => `${r.runId}:${r.state}`)
                .join()}
            />
          )}
        </>
      )}
    </div>
  );
}

function Summary({ economics }: { economics: Economics }) {
  const { actual, adwave } = economics;
  return (
    <section className="payroll-summary" aria-label="Состояние периода">
      <div className="payroll-summary-head">
        {adwave && <Freshness state={adwave.freshness} />}
        <ActualState economics={economics} />
        {adwave?.updatedAt && (
          <span className="muted-line">
            Обновлено {formatDateTime(adwave.updatedAt)}
          </span>
        )}
      </div>
      <dl className="detail-grid">
        <Detail label="Чек">
          {economics.checkKzt ? money(economics.checkKzt) : 'Не указан'}
          {adwave?.checkSource === 'PERIOD_FACTS' && ' (из данных периода)'}
        </Detail>
        <Detail label="ФОТ подтверждённый">{money(actual.fotApproved)}</Detail>
        <Detail label="ФОТ предварительный">
          {money(actual.fotPreliminary)}
        </Detail>
        <Detail label="Доля окладов">{money(actual.salaryShare)}</Detail>
        {adwave?.refundKzt && (
          <Detail label="Возврат клиенту, отдельно от ФОТ">
            {money(adwave.refundKzt)}
          </Detail>
        )}
      </dl>
      {adwave?.profileSource === 'PARAMETERS' && (
        <p className="hint">
          Плана нет: налог и административная доля посчитаны по финансовому
          профилю на дату начала периода.
        </p>
      )}
      <Gaps economics={economics} />
    </section>
  );
}

function Gaps({ economics }: { economics: Economics }) {
  const { reasons = [], fotKnown, fotTotal } = economics.actual;
  if (reasons.length === 0) return null;
  const problems = economics.adwave?.problems ?? [];
  return (
    <div className="hint is-warning">
      <strong>Посчитано не всё</strong>
      {!fotTotal && fotKnown && <> Известная часть ФОТ: {money(fotKnown)}.</>}
      <ul className="plain-list">
        {reasons.map((code) => {
          const own = problems.filter((p) => p.code === code);
          const fix = FIX[code];
          return (
            <li key={code}>
              <span>{NOT_CALCULATED[code]}</span>
              <div className="muted-line">
                {own.map((p) => (
                  <div key={JSON.stringify(p)}>
                    {[
                      p.month && formatMonth(p.month),
                      p.employeeName,
                      p.issue && issueLabel(p.issue),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                ))}
                {fix && <div>Где исправить: {fix}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
