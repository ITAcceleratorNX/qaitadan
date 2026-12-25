import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { saveBlob } from '../../shared/lib/download';
import { signedMoney } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { useToast } from '../../shared/ui/Toast';
import { ReasonModal } from '../accruals/ReasonModal';
import { isZero } from '../production-payroll/Amount';
import { statementsApi, type Statement } from './api';
import { moveQuestion } from './moveQuestion';
import type { StatementActions } from './useStatement';
import type { StatementParams } from './useStatementParams';

const DONE = {
  submit: 'Ведомость отправлена на проверку',
  approve: 'Ведомость утверждена',
  close: 'Месяц закрыт, остатки переданы дальше',
} as const;

/**
 * Доступные сейчас действия: список присылает сервер. Каждое относится ко всей ведомости, а не
 * к видимым строкам.
 */
export function StatementActionBar({
  actions: { form, move, isPending },
  statement,
  params,
}: {
  actions: StatementActions;
  statement: Statement;
  params: StatementParams;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [isReturning, setIsReturning] = useState(false);
  const { id, version, allowedActions: allowed } = statement;
  const isOldVersion =
    params.revision !== null && params.revision !== statement.revision;

  const refresh = async () => {
    const next = await form.mutateAsync({
      // Черновик собирают из расчёта, разницу с которым показал экран
      runId: statement.update?.runId ?? statement.run.id,
      expectedRevision: statement.revision,
    });
    const change = statement.update?.difference ?? '0';
    toast.success(
      next.revision === statement.revision
        ? 'Изменений нет: ведомость актуальна'
        : `Собрана версия ${String(next.revision)}${isZero(change) ? '' : `, к выплате ${signedMoney(change)}`}`,
    );
  };
  const decide = async (kind: keyof typeof DONE) => {
    if (
      kind !== 'submit' &&
      !(await confirm(moveQuestion(kind, statement, params.isFiltered)))
    )
      return;
    await move.mutateAsync({ kind, id, version });
    toast.success(DONE[kind]);
  };
  // Ошибку действия показывает экран под кнопками, поэтому отказ здесь уже обработан
  const run = (action: Promise<unknown>) => {
    action.catch(() => undefined);
  };
  const button = (
    label: string,
    onClick: () => void,
    variant: 'primary' | 'secondary' | 'danger' = 'primary',
  ) => (
    <Button variant={variant} loading={isPending} onClick={onClick}>
      {label}
    </Button>
  );
  return (
    <div className="filter-bar-actions">
      {allowed.includes('EXPORT') && (
        <ExportButton
          id={id}
          revision={params.revision ?? statement.revision}
        />
      )}
      {!isOldVersion && (
        <>
          {allowed.includes('RETURN') &&
            button(
              'Вернуть',
              () => {
                setIsReturning(true);
              },
              'secondary',
            )}
          {allowed.includes('REFRESH') &&
            button(
              'Обновить',
              () => {
                run(refresh());
              },
              statement.isCurrent ? 'secondary' : 'primary',
            )}
          {allowed.includes('SUBMIT') &&
            button('Отправить на проверку', () => {
              run(decide('submit'));
            })}
          {allowed.includes('APPROVE') &&
            button('Утвердить', () => {
              run(decide('approve'));
            })}
          {allowed.includes('CLOSE') &&
            button(
              'Закрыть месяц',
              () => {
                run(decide('close'));
              },
              'danger',
            )}
        </>
      )}
      {isReturning && (
        <ReasonModal
          title="Вернуть ведомость на доработку"
          hint="Напишите, что исправить: комментарий увидит тот, кто готовит ведомость, и он останется в истории."
          submitLabel="Вернуть"
          onSubmit={async (comment) => {
            await move.mutateAsync({ kind: 'return', comment, id, version });
            toast.success('Ведомость возвращена на доработку');
          }}
          onClose={() => {
            move.reset();
            setIsReturning(false);
          }}
        />
      )}
    </div>
  );
}

/** Первая версия месяца. */
export function FormButton({
  form,
  runId,
}: {
  form: StatementActions['form'];
  runId: string;
}) {
  const toast = useToast();
  return (
    <Button
      loading={form.isPending}
      onClick={() => {
        form.mutate(
          { runId, expectedRevision: null },
          {
            onSuccess: () => {
              toast.success('Ведомость сформирована');
            },
          },
        );
      }}
    >
      Сформировать ведомость
    </Button>
  );
}

function ExportButton({ id, revision }: { id: string; revision: number }) {
  const toast = useToast();
  const download = useMutation({
    mutationFn: () => statementsApi.exportXlsx({ id, revision }),
    onSuccess: ({ blob, name }) => {
      saveBlob(blob, name);
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });
  return (
    <Button
      variant="secondary"
      loading={download.isPending}
      onClick={() => {
        download.mutate();
      }}
    >
      Скачать Excel
    </Button>
  );
}
