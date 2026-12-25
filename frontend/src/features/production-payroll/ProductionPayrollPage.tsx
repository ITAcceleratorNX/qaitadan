import { useState } from 'react';
import { today } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/Feedback';
import {
  ErrorBanner,
  Loading,
  ProtectedError,
} from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { formatMonth, monthOf, monthOptions } from '../accruals/format';
import { AdjustmentDialog } from './AdjustmentDialog';
import type { MonthState } from './api';
import { MonthPanel } from './MonthPanel';
import { Registry } from './Registry';
import { useCalculate, usePayrollMonth } from './usePayrollMonth';
import { useRegistryParams, type RegistryParams } from './useRegistryParams';
import { VersionSelect } from './VersionSelect';

/**
 * Финансы → Начисления Production (ТЗ 3.2 §7): расчёт месяца, реестр получателей и расшифровка
 * до источника. Выплаты и закрытие ведомости — этап 3.3.
 */
export default function ProductionPayrollPage() {
  const params = useRegistryParams();
  const { direction } = params;
  if (!direction)
    return (
      <EmptyState
        title="Нет доступных направлений"
        description="Расчёт открыт тем, чья роль действует в направлении Production."
      />
    );
  return (
    <DirectionPayroll
      key={`${direction.id}/${params.month}`}
      directionId={direction.id}
      params={params}
    />
  );
}

function DirectionPayroll({
  directionId,
  params,
}: {
  directionId: string;
  params: RegistryParams;
}) {
  const { month, versionId } = params;
  const query = usePayrollMonth(directionId, month);
  const state = query.data;
  const run = state?.run ?? null;
  const isCurrent = !versionId || versionId === run?.id;
  const calculate = useCalculate(directionId, month, run);
  return (
    <div>
      <div className="filter-bar">
        <div className="filter-bar-fields">
          <Select
            aria-label="Месяц"
            value={month}
            onChange={params.setMonth}
            options={monthOptions(monthOf(today()))}
          />
          {params.directions.length > 1 && (
            <Select
              aria-label="Направление"
              value={directionId}
              onChange={params.setDirection}
              options={params.directions.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
            />
          )}
          {run && (
            <VersionSelect
              active={run}
              value={versionId}
              onChange={params.setVersion}
            />
          )}
        </div>
        {state && isCurrent && (
          <MonthActions state={state} calculate={calculate} />
        )}
      </div>
      <ErrorBanner error={calculate.error} />
      {calculate.isPending && (
        <p className="hint" role="status">
          Считаем оклады, проекты, принятые работы и комиссии за{' '}
          {formatMonth(month)}…
        </p>
      )}
      {/* Прежний результат остаётся на экране: сбой проверки не должен его прятать */}
      {!state && <ProtectedError error={query.error} />}
      {query.isPending && <Loading />}
      {state && !run && <NotCalculated state={state} />}
      {state && run && (
        <>
          {isCurrent ? (
            <MonthPanel
              state={state}
              onIssues={() => {
                params.set({ state: 'NEEDS_CLARIFICATION' });
              }}
              onAwaiting={() => {
                params.set({ state: 'AWAITING_EVENT' });
              }}
            />
          ) : (
            <div className="hint is-warning notice-line">
              Показана прежняя версия расчёта, сейчас действует другая.
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  params.setVersion('');
                }}
              >
                К действующей
              </Button>
            </div>
          )}
          <Registry
            runId={isCurrent ? run.id : versionId}
            isCurrent={isCurrent}
            state={state}
            params={params}
          />
        </>
      )}
    </div>
  );
}

function MonthActions({
  state,
  calculate,
}: {
  state: MonthState;
  calculate: ReturnType<typeof useCalculate>;
}) {
  const [isAdjusting, setIsAdjusting] = useState(false);
  if (state.periodStatus !== 'OPEN') return null;
  return (
    <div className="filter-bar-actions">
      {state.canAdjust && state.run && (
        <Button
          variant="secondary"
          onClick={() => {
            setIsAdjusting(true);
          }}
        >
          Поправка
        </Button>
      )}
      {state.canCalculate && (
        <Button
          loading={calculate.isPending}
          onClick={() => {
            calculate.mutate();
          }}
        >
          {state.run ? 'Пересчитать' : 'Рассчитать'}
        </Button>
      )}
      {isAdjusting && (
        <AdjustmentDialog
          directionId={state.directionId}
          month={state.month}
          isMonthOpen
          onClose={() => {
            setIsAdjusting(false);
          }}
        />
      )}
    </div>
  );
}

function NotCalculated({ state }: { state: MonthState }) {
  const month = formatMonth(state.month);
  if (state.periodStatus !== 'OPEN')
    return (
      <EmptyState
        title={`За ${month} расчёта нет`}
        description="Месяц уже подтверждён, запустить новый расчёт нельзя."
      />
    );
  return (
    <EmptyState
      title={`За ${month} расчёта ещё нет`}
      description={
        state.canCalculate
          ? 'Нажмите «Рассчитать». Дальше суммы обновляются сами, когда меняются проекты, условия или принятые работы.'
          : 'Его запускает финансист или руководитель направления.'
      }
    />
  );
}
