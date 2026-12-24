import { compare } from '../../shared/lib/decimal';
import { Link } from 'react-router-dom';
import {
  formatDate,
  formatDateTime,
  signedMoney,
} from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Detail, formatMonth, PeriodStatus } from '../accruals/format';
import type { Economics } from '../project-economics/api';
import { money } from '../project-economics/format';
import type { Production } from './api';
import { CostsBreakdown } from './CostsBreakdown';
import {
  ARTICLES,
  METRIC,
  metricDelta,
  metricValue,
  pick,
  Reasons,
} from './format';

/**
 * Экономика периода Production (ТЗ 3.4 §6): статьи плана и расчётного факта, полнота,
 * версия и расшифровка затрат. Открыта в карточке проекта и в сводном отчёте.
 */
export function ProductionEconomics({
  economics,
  production,
}: {
  economics: Economics;
  production: Production;
}) {
  return (
    <div className="report-table is-compact">
      <Head economics={economics} production={production} />
      <Articles production={production} />
      {!production.plan && (
        <p className="hint">Плана периода нет: отклонения не считаются.</p>
      )}
      {production.plan && production.plan.fot === null && (
        <p className="hint">
          В плане одна сумма на всю команду, получатели не указаны. Поэтому
          сравнивается стоимость команды, а не ФОТ и подряд отдельно.
        </p>
      )}
      <Notes production={production} />
      <CostsBreakdown
        periodId={economics.projectPeriodId}
        projectId={economics.projectId}
        version={production.version}
      />
      <p className="hint">
        Маржа — расчёт по модели, а не бухгалтерская прибыль.
      </p>
    </div>
  );
}

function Head({
  economics,
  production,
}: {
  economics: Economics;
  production: Production;
}) {
  const { freshness, updatedAt, complete, fact } = production;
  const preliminary = compare(fact.teamPreliminary ?? '0', '0') !== 0;
  return (
    <section className="payroll-summary" aria-label="Состояние периода">
      <div className="payroll-summary-head">
        {freshness === 'STALE' && (
          <StatusBadge tone="warning">Данные устарели</StatusBadge>
        )}
        {!complete ? (
          <StatusBadge tone="warning">Данные неполные</StatusBadge>
        ) : preliminary ? (
          <StatusBadge tone="info">Предварительно</StatusBadge>
        ) : (
          <StatusBadge tone="success">Подтверждено</StatusBadge>
        )}
        <span className="muted-line">
          {updatedAt
            ? `Рассчитано ${formatDateTime(updatedAt)}`
            : 'Начисления ещё не рассчитаны'}
          {' · '}версия {production.version.slice(0, 8)}
        </span>
      </div>
      <dl className="detail-grid">
        <Detail label="Договорный период">
          {formatDate(economics.startsOn)} — {formatDate(economics.endsOn)}
        </Detail>
        <Detail label="Сумма договора">
          {economics.checkKzt ? money(economics.checkKzt) : 'Не указана'}
        </Detail>
        <Detail label="Начисления по месяцам">
          {production.months.map((m) => (
            <div key={m.month}>
              {formatMonth(m.month)}:{' '}
              {m.status ? <PeriodStatus status={m.status} /> : 'не рассчитан'}
            </div>
          ))}
        </Detail>
      </dl>
      {freshness === 'STALE' && (
        <p className="hint is-warning">
          После расчёта месяца изменились условия оплаты, команда или договор.
          Показаны прежние суммы: пересчитайте месяц в разделе{' '}
          <Link to="/finance/accruals">«Начисления»</Link>.
        </p>
      )}
      {production.problems.length > 0 && (
        <div className="hint is-warning">
          <strong>Чего не хватает для расчёта</strong>
          <Reasons reasons={production.problems} />
          {fact.team === null && (
            <div>
              Уже известно: ФОТ {money(production.known.fot)}, подряд{' '}
              {money(production.known.contractors)}.
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Articles({ production }: { production: Production }) {
  const { plan, fact, deviation } = production;
  return (
    <DataTable
      label="План и расчётный факт"
      rows={ARTICLES.map((key) => ({ key }))}
      rowKey={(r) => r.key}
      empty={null}
      columns={[
        {
          key: 'label',
          header: 'Статья',
          render: ({ key }) =>
            key === 'teamConfirmed' || key === 'teamPreliminary' ? (
              <span className="muted-line">{METRIC[key]}</span>
            ) : (
              METRIC[key]
            ),
        },
        {
          key: 'plan',
          header: 'План',
          align: 'end',
          render: ({ key }) =>
            plan &&
            plan.fot === null &&
            (key === 'fot' || key === 'contractors')
              ? 'Нет разбивки плана'
              : metricValue(key, pick(plan, key)),
        },
        {
          key: 'fact',
          header: 'Расчётный факт',
          align: 'end',
          render: ({ key }) => {
            const value = pick(fact, key);
            if (value) return metricValue(key, value);
            // Процент при нулевом чеке не считается: это не пропуск данных
            return key === 'marginPct' && fact.margin ? '—' : 'Не рассчитано';
          },
        },
        {
          key: 'deviation',
          header: 'Отклонение',
          align: 'end',
          render: ({ key }) => metricDelta(key, pick(deviation, key)),
        },
      ]}
    />
  );
}

/** Что показано рядом с расчётом: премии, поздние поправки, источник ставок. */
function Notes({ production }: { production: Production }) {
  const { bonuses, lateAdjustments: late, profileSource } = production;
  return (
    <>
      {bonuses && (
        <p className="hint is-warning">
          Премии и комиссии {money(bonuses)} показаны отдельно и маржу не
          уменьшают: правило их учёта ещё не утверждено.
        </p>
      )}
      {late && (
        <p className="hint">
          Поправки, внесённые после месяца работы: {signedMoney(late.amount)}.
          Маржа изменилась на {signedMoney(late.marginEffect)}
          {late.lastAt && `, последняя — ${formatDateTime(late.lastAt)}`}.
        </p>
      )}
      {profileSource === 'PARAMETERS' && (
        <p className="hint">
          Налог и административные расходы посчитаны по финансовому профилю на
          дату начала периода.
        </p>
      )}
    </>
  );
}
