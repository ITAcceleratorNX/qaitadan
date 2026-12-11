import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../shared/api/errors';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDateTime, formatMoney } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import {
  ErrorBanner,
  Loading,
  ProtectedError,
} from '../../shared/ui/QueryState';
import { useToast } from '../../shared/ui/Toast';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { accrualsApi, periodsApi, type Calculation, type Period } from './api';
import { Detail, formatMonth, PeriodStatus } from './format';
import { PreviewModal } from './PreviewModal';
import { ReasonModal } from './ReasonModal';

const notFound = (error: unknown) =>
  error instanceof ApiError && error.status === 404;

/** Итоги месяца по видам в области пользователя: сколько строк и на какую сумму. */
function PeriodTotals({ period }: { period: Period }) {
  const { label } = useReferences();
  const lines = period.lines ?? [];
  const blockers = period.blockers ?? [];
  return (
    <>
      {lines.length > 0 && (
        <ul className="plain-list" aria-label="Итоги месяца">
          {lines.map((line) => (
            <li key={`${line.kind}:${line.status}`}>
              {label('accrualKind', line.kind)} ·{' '}
              {label('accrualStatus', line.status)}: {line.count} на{' '}
              {formatMoney(line.amountKzt)}
            </li>
          ))}
        </ul>
      )}
      {blockers.length > 0 && (
        <div className="error-banner" role="status">
          Требуют уточнения:{' '}
          {blockers
            .map(
              (blocker) =>
                `${label('accrualBlocker', blocker.code)} — ${String(blocker.count)}`,
            )
            .join('; ')}
        </div>
      )}
    </>
  );
}

/**
 * Расчётный месяц (ТЗ финансов §7, ADR-29 D4): статус, итоги, предпросмотр и расчёт,
 * подтверждение, возврат в работу и закрытие. Действия — по правам из /auth/me.
 */
export function PeriodPanel({ month }: { month: string }) {
  const { can } = useAuth();
  const canCalculate = can('accrual.calculate');
  const canApprove = can('accrual.approve');
  const canClose = can('accrual.period.close');
  const confirm = useConfirm();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<Calculation>();
  const [reopening, setReopening] = useState(false);

  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...periodsApi.key, month],
    queryFn: ({ signal }) => periodsApi.get(month, signal),
  });
  const period = query.data;
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: periodsApi.key }),
      queryClient.invalidateQueries({ queryKey: accrualsApi.key }),
    ]);
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: refresh,
    // Конфликт версии или статуса: показываем ошибку и перечитываем месяц
    onError: refresh,
  });
  const previewing = useMutation({
    mutationFn: () => periodsApi.preview(month),
    onSuccess: setPreview,
  });

  const act = async (
    question: Parameters<typeof confirm>[0],
    run: (current: Period) => Promise<unknown>,
    done: string,
  ) => {
    if (!period || !(await confirm(question))) return;
    try {
      await action.mutateAsync(() => run(period));
      toast.success(done);
    } catch {
      // Ошибка уже на экране (action.error), а месяц перечитан
    }
  };

  return (
    <section className="card-section" aria-labelledby="accrual-period">
      <div className="card-section-head">
        <h3 id="accrual-period">Расчётный месяц: {formatMonth(month)}</h3>
        {period && <PeriodStatus status={period.status} />}
      </div>
      {query.isPending ? (
        <Loading />
      ) : period ? (
        <>
          <dl className="detail-grid">
            {period.confirmedAt && (
              <Detail label="Подтверждён">
                {formatDateTime(period.confirmedAt)}
              </Detail>
            )}
            {period.closedAt && (
              <Detail label="Закрыт">{formatDateTime(period.closedAt)}</Detail>
            )}
            {period.reopenReason && (
              <Detail label="Возвращён в работу">{period.reopenReason}</Detail>
            )}
          </dl>
          <PeriodTotals period={period} />
        </>
      ) : notFound(query.error) ? (
        <p className="hint">
          За этот месяц начислений ещё нет. Сдельные строки появятся при приёмке
          задач, оклады и ставки — после расчёта.
        </p>
      ) : (
        <ProtectedError error={query.error} />
      )}
      <ErrorBanner error={action.error ?? previewing.error} />
      <div className="button-row">
        {canCalculate &&
          period?.status !== 'CONFIRMED' &&
          period?.status !== 'CLOSED' && (
            <Button
              variant="secondary"
              size="sm"
              loading={previewing.isPending}
              onClick={() => {
                previewing.mutate();
              }}
            >
              Предпросмотр расчёта
            </Button>
          )}
        {canApprove && period?.status === 'OPEN' && (
          <Button
            size="sm"
            loading={action.isPending}
            onClick={() =>
              void act(
                {
                  title: `Подтвердить ${formatMonth(month)}?`,
                  message:
                    'Все черновики месяца станут подтверждёнными и больше не изменятся. Исправления — только корректировкой.',
                  confirmLabel: 'Подтвердить',
                },
                (current) => periodsApi.confirm(month, current.version),
                'Месяц подтверждён',
              )
            }
          >
            Подтвердить месяц
          </Button>
        )}
        {canApprove && period?.status === 'CONFIRMED' && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setReopening(true);
            }}
          >
            Вернуть в работу
          </Button>
        )}
        {canClose && period?.status === 'CONFIRMED' && (
          <Button
            variant="danger"
            size="sm"
            loading={action.isPending}
            onClick={() =>
              void act(
                {
                  title: `Закрыть ${formatMonth(month)}?`,
                  message:
                    'Закрытый месяц нельзя вернуть в работу. Исправления пойдут корректировками в открытый месяц.',
                  confirmLabel: 'Закрыть месяц',
                  danger: true,
                },
                (current) => periodsApi.close(month, current.version),
                'Месяц закрыт',
              )
            }
          >
            Закрыть месяц
          </Button>
        )}
      </div>
      {preview && (
        <PreviewModal
          preview={preview}
          canCalculate={canCalculate}
          onClose={() => {
            setPreview(undefined);
          }}
        />
      )}
      {reopening && period && (
        <ReasonModal
          title={`Вернуть ${formatMonth(month)} в работу`}
          hint="Подтверждённые строки останутся неизменными; месяц снова можно пересчитать и подтвердить."
          submitLabel="Вернуть в работу"
          onSubmit={async (reason) => {
            await action.mutateAsync(() =>
              periodsApi.reopen(month, period.version, reason),
            );
            toast.success('Месяц возвращён в работу');
          }}
          onClose={() => {
            setReopening(false);
          }}
        />
      )}
    </section>
  );
}
