import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { productionPayrollApi, runKey, type Line, type Recipient } from './api';
import { LineCard } from './LineCard';
import type { FixAccess, LineDialog } from './lineFix';
import { groupLines } from './lineGroups';
import { calculatedTotal } from './LineState';
import { LineDialogs } from './LineDialogs';
import { RemovedLines } from './RemovedLines';

/** Столько строк видно целиком: раскрывать каждую незачем. */
const SHORT_LIST = 4;

/**
 * Расшифровка получателя: проект, роль и основание каждой суммы. Правки месяца открываются
 * отсюда же, поэтому возвращаться в реестр за следующим шагом не нужно.
 */
export function RecipientModal({
  runId,
  month,
  projectId,
  recipient: opened,
  access,
  canEdit,
  canAdjust,
  onClose,
}: {
  runId: string;
  month: string;
  projectId: string | undefined;
  recipient: Recipient;
  access: Pick<FixAccess, 'directionId' | 'canCalculate'>;
  /** Действующая версия открытого месяца: суммы и факты ещё можно менять */
  canEdit: boolean;
  canAdjust: boolean;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const [dialog, setDialog] = useState<{ kind: LineDialog; line: Line }>();
  const filter = {
    employeeId: opened.employeeId,
    ...(projectId && { projectId }),
  };
  // Пока окно открыто, расчёт мог обновиться: сумма в заголовке — из той же версии, что строки
  const fresh = useQuery({
    ...SENSITIVE,
    queryKey: [...runKey(runId), 'recipient', filter],
    queryFn: ({ signal }) =>
      productionPayrollApi.recipients(
        runId,
        { ...filter, page: 1, limit: 1 },
        signal,
      ),
  });
  const recipient = fresh.data?.items[0] ?? opened;
  const list = usePagedQuery(
    [...runKey(runId), 'lines', filter],
    (page, signal) =>
      productionPayrollApi.lines(runId, { ...filter, ...page }, signal),
    { sensitive: true },
  );
  const fix: FixAccess = {
    can,
    directionId: access.directionId,
    canCalculate: access.canCalculate && canEdit,
  };
  const actionsOf = (line: Line): LineDialog[] => [
    ...(fix.canCalculate && line.kind === 'COMMISSION' && line.period
      ? (['commission'] as const)
      : []),
    ...(fix.canCalculate && line.basis.enteredAmount !== null
      ? (['salary'] as const)
      : []),
    ...(canAdjust && line.kind !== 'ADJUSTMENT' && canBeAdjusted(line)
      ? (['adjust'] as const)
      : []),
    ...(canAdjust &&
    canEdit &&
    line.kind === 'ADJUSTMENT' &&
    line.accrualStatus === 'DRAFT'
      ? (['cancel'] as const)
      : []),
  ];
  return (
    <Modal title={recipient.employeeName} onClose={onClose}>
      <p>
        {projectId ? 'По проекту: ' : 'Рассчитано: '}
        <strong>{calculatedTotal(recipient)}</strong>
        {!recipient.isComplete && ' (неполный итог)'}
        {recipient.isSalaryShared &&
          !projectId &&
          '. Оклад общий с другими направлениями и начисляется один раз.'}
      </p>
      <ProtectedError error={list.error} />
      {list.isPending && <Loading />}
      {groupLines(list.items).map((project) => (
        <section key={project.id} className="card-section">
          <h3>{project.name ?? 'Вне проектов'}</h3>
          {project.roles.map((role) => (
            <div key={role.id}>
              {role.name && <p className="muted-line">Роль: {role.name}</p>}
              {role.lines.map((line) => (
                <LineCard
                  key={line.key}
                  line={line}
                  isOpen={list.total <= SHORT_LIST}
                  access={fix}
                  actions={actionsOf(line)}
                  onDialog={(kind) => {
                    setDialog({ kind, line });
                  }}
                />
              ))}
            </div>
          ))}
        </section>
      ))}
      <LoadMore
        shown={list.items.length}
        total={list.total}
        onClick={list.loadMore}
      />
      <RemovedLines runId={runId} filter={filter} />
      {dialog && (
        <LineDialogs
          {...dialog}
          month={month}
          isMonthOpen={canEdit}
          directionId={access.directionId}
          recipient={recipient}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
    </Modal>
  );
}

/**
 * Исправить поправкой можно начисление из реестра или сумму, которая не вошла в подтверждённый
 * месяц. У строки без суммы сначала исправляют источник.
 */
const canBeAdjusted = ({ state, accrualId, diverges }: Line) =>
  state === 'CALCULATED' && (accrualId !== null || diverges);
