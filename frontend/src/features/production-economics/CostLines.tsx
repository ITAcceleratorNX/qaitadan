import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  formatDate,
  formatQuantity,
  signedMoney,
} from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { formatMonth } from '../accruals/format';
import type { Costs } from '../project-economics/api';
import { money } from '../project-economics/format';

export type Line = Costs['items'][number];
export const ARTICLE: Record<Line['article'], string> = {
  FOT: 'ФОТ',
  CONTRACTORS: 'Подряд',
};
export const COMPONENT: Record<Line['component'], string> = {
  SALARY: 'Доля оклада',
  PROJECT_RATE: 'Проектная ставка',
  PER_UNIT: 'Сдельная работа',
  MANUAL: 'Ручное начисление',
  ADJUSTMENT: 'Поправка',
  BONUS: 'Премия',
  COMMISSION: 'Комиссия',
};
export const EXCLUSION: Record<NonNullable<Line['exclusion']>, string> = {
  SHARED_MONTH: 'Не вошла: оклад делят два периода месяца',
  ADMIN_EXPENSES: 'Не вошла: оклад уже в административных расходах',
  ADMIN_SPLIT_MISSING: 'Не вошла: часть оклада уже в административных расходах',
  BONUS_RULE_MISSING: 'Не вошла: правило учёта премий не утверждено',
  PERIOD_UNKNOWN: 'Не вошла: неясно, к какому периоду относится',
};
/** Начисления периода со ссылками на принятую работу, назначение и расчётный месяц. */
export function Lines({
  lines,
  projectId,
  footer,
}: {
  lines: Line[];
  projectId: string;
  footer: ReactNode;
}) {
  return (
    <DataTable<Line>
      label="Начисления периода"
      rows={lines}
      // Строка с двумя отрезками договора здесь одна: повторов ID нет
      rowKey={(r) => r.accrualId}
      empty={<p className="hint">Начислений по отбору нет.</p>}
      columns={[
        {
          key: 'employee',
          header: 'Получатель',
          render: (r) => (
            <>
              {r.employeeName}
              <div className="muted-line">
                {ARTICLE[r.article]}
                {r.roleName && ` · ${r.roleName}`}
              </div>
            </>
          ),
        },
        {
          key: 'basis',
          header: 'Основание',
          render: (r) => <Basis line={r} projectId={projectId} />,
        },
        {
          key: 'amount',
          header: 'Сумма',
          align: 'end',
          render: (r) =>
            r.exclusion ? (
              <span className="muted-line">{money(r.amount)}</span>
            ) : (
              <strong>{money(r.amount)}</strong>
            ),
        },
        {
          key: 'status',
          header: 'Статус',
          render: (r) => (
            <>
              {r.confirmed ? (
                <StatusBadge tone="success">Подтверждено</StatusBadge>
              ) : (
                <StatusBadge tone="info">Предварительно</StatusBadge>
              )}
              {r.exclusion && (
                <div className="muted-line">{EXCLUSION[r.exclusion]}</div>
              )}
            </>
          ),
        },
      ]}
      footer={footer}
    />
  );
}

function Basis({ line: r, projectId }: { line: Line; projectId: string }) {
  return (
    <div className="basis-cell">
      {COMPONENT[r.component]}, {formatMonth(r.month)}
      {r.salary && (
        <div className="muted-line">
          Оклад {money(r.salary.amount)}
          {r.salary.plannedProjects &&
            ` / норматив проектов ${String(r.salary.plannedProjects)}`}
        </div>
      )}
      {r.quantity && r.unitRate && (
        <div className="muted-line">
          {formatQuantity(r.quantity)} × {money(r.unitRate)}
        </div>
      )}
      {r.adjustsAccrualId && (
        <div className="muted-line">
          Внесена {formatDate(r.registeredAt.slice(0, 10))}, влияние на маржу{' '}
          {signedMoney(r.marginEffect)}
        </div>
      )}
      {r.comment && <div className="muted-line">{r.comment}</div>}
      <div className="muted-line">
        {r.taskId && (
          <>
            <Link to={`/tasks/${r.taskId}`}>Принятая работа</Link>
            {' · '}
          </>
        )}
        {r.assignmentId && (
          <>
            <Link to={`/projects/list/${projectId}?tab=team`}>Назначение</Link>
            {' · '}
          </>
        )}
        <Link to={`/finance/accruals?month=${r.registeredMonth}`}>
          Начисления за {formatMonth(r.registeredMonth)}
        </Link>
      </div>
    </div>
  );
}
