import { Link } from 'react-router-dom';
import { isAccessDenied } from '../../shared/api/errors';
import { formatDateTime } from '../../shared/lib/format';
import { Button, buttonClass } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/Feedback';
import {
  ErrorBanner,
  Loading,
  ProtectedError,
} from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { payrollLink } from '../production-payroll/links';
import { MonthFields } from '../production-payroll/MonthFields';
import type { StatementMonth } from './api';
import { FormButton, StatementActionBar } from './StatementActionBar';
import { StatementView } from './StatementView';
import {
  useStatementActions,
  useStatementMonth,
  type StatementActions,
} from './useStatement';
import { useStatementParams, type StatementParams } from './useStatementParams';
import { StatementVersionSelect } from './StatementVersionSelect';

/**
 * Финансы → Зарплата → Production → Ведомости (ТЗ 3.3 §5): собрать из расчёта 3.2, проверить, утвердить
 * целиком, закрыть месяц и выгрузить. Итог вручную не вводится.
 */
export default function ProductionStatementsPage() {
  const params = useStatementParams();
  const { direction, month } = params;
  if (!direction)
    return (
      <EmptyState
        title="Нет доступных направлений"
        description="Ведомости открыты тем, чья роль действует в направлении Production."
      />
    );
  return (
    <DirectionStatement
      key={`${direction.id}/${month}`}
      directionId={direction.id}
      params={params}
    />
  );
}

function DirectionStatement({
  directionId,
  params,
}: {
  directionId: string;
  params: StatementParams;
}) {
  const { month } = params;
  const query = useStatementMonth(directionId, month);
  const actions = useStatementActions(directionId, month);
  // Доступ отозвали — суммы с экрана убираются; другой сбой прежний результат не прячет
  const state = isAccessDenied(query.error) ? undefined : query.data;
  const statement = state?.statement ?? null;
  return (
    <div>
      <div className="filter-bar">
        <div className="filter-bar-fields">
          <MonthFields
            month={month}
            directionId={directionId}
            directions={params.directions}
            onMonth={params.setMonth}
            onDirection={params.setDirection}
          />
          {statement && (
            <StatementVersionSelect
              statement={statement}
              value={params.revision}
              onChange={params.setRevision}
            />
          )}
        </div>
        {statement && (
          <StatementActionBar
            actions={actions}
            statement={statement}
            params={params}
          />
        )}
      </div>
      <ErrorBanner error={actions.error} />
      {query.error && (
        <LoadError
          error={query.error}
          loadedAt={state ? query.dataUpdatedAt : null}
          isRetrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      )}
      {query.isPending && <Loading />}
      {state && !statement && <NoStatement state={state} form={actions.form} />}
      {statement && <StatementView statement={statement} params={params} />}
    </div>
  );
}

/** Сбой загрузки (ТЗ 3.3 §5): что на экране, от какого времени и как повторить. */
function LoadError({
  error,
  loadedAt,
  isRetrying,
  onRetry,
}: {
  error: unknown;
  loadedAt: number | null;
  isRetrying: boolean;
  onRetry: () => void;
}) {
  if (isAccessDenied(error)) return <ProtectedError error={error} />;
  return (
    <>
      <ProtectedError error={error} />
      <div className="hint notice-line">
        {loadedAt === null
          ? 'Ведомость ещё не загружена.'
          : `Показаны данные на ${formatDateTime(new Date(loadedAt).toISOString())}.`}
        <Button
          size="sm"
          variant="secondary"
          loading={isRetrying}
          onClick={onRetry}
        >
          Повторить
        </Button>
      </div>
    </>
  );
}

/** Ведомость собирают только из расчёта: пустой ведомости с нулём не бывает. */
function NoStatement({
  state,
  form,
}: {
  state: StatementMonth;
  form: StatementActions['form'];
}) {
  const month = formatMonth(state.month);
  if (!state.run)
    return (
      <EmptyState
        title={`За ${month} расчёта ещё нет`}
        description="Ведомость собирается из расчёта. Сначала рассчитайте месяц."
        action={
          <Link
            className={buttonClass({})}
            to={payrollLink(state.directionId, state.month)}
          >
            Открыть «Начисления»
          </Link>
        }
      />
    );
  if (state.periodStatus !== 'OPEN')
    return (
      <EmptyState
        title={`За ${month} ведомости нет`}
        description="Месяц уже подтверждён в разделе «Начисления»: ведомость для него не формируют."
      />
    );
  return (
    <EmptyState
      title={`Ведомости за ${month} ещё нет`}
      description={
        state.canForm
          ? `Она соберётся из расчёта версии ${String(state.run.versionNo)}. Суммы переносятся как есть.`
          : 'Её формирует финансист или руководитель направления.'
      }
      action={state.canForm && <FormButton form={form} runId={state.run.id} />}
    />
  );
}
