import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { sum } from '../../../shared/lib/decimal';
import { saveBlob } from '../../../shared/lib/download';
import {
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { useConfirm } from '../../../shared/ui/ConfirmDialog';
import { DataTable, type Column } from '../../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../../shared/ui/Feedback';
import { ErrorBanner, ProtectedError } from '../../../shared/ui/QueryState';
import { Select } from '../../../shared/ui/Select';
import { useToast } from '../../../shared/ui/Toast';
import { Issues } from '../Issues';
import { issueLabel } from '../labels';
import { payrollKey } from '../api';
import { Discrepancies } from './Discrepancies';
import { ReturnModal } from './ReturnModal';
import { StatementChangesView } from './StatementChanges';
import { StatementRowDetails } from './StatementRowDetails';
import {
  BLOCKER,
  STATEMENT_STATUS,
  statementKey,
  statementsApi,
  type RowsFilter,
  type Statement,
  type StatementRow,
} from './api';

const TONE: Record<string, 'info' | 'warning' | 'success' | 'neutral'> = {
  DRAFT: 'neutral',
  ON_REVIEW: 'info',
  APPROVED: 'success',
  CLOSED: 'success',
};

/**
 * Финансы → Зарплата → AdWave → Ведомости (ТЗ 2.3–2.4 §5): сформировать из расчёта 2.2,
 * проверить, утвердить целиком, закрыть и выгрузить. Суммы — из зафиксированной версии;
 * ручного ввода итогов нет. Фильтры меняют только отображение.
 */
export function StatementsPanel({ month }: { month: string }) {
  const cache = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<RowsFilter>({ page: 1 });
  const [returning, setReturning] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  // Ключ повтора живёт, пока действие не завершилось: двойное нажатие — один запрос
  const keys = useRef<Record<string, string>>({});
  const keyFor = (action: string, revision: number) => {
    const name = `${action}/${String(revision)}`;
    keys.current[name] ??= crypto.randomUUID();
    return keys.current[name];
  };
  const state = useQuery({
    ...SENSITIVE,
    queryKey: statementKey(month),
    queryFn: ({ signal }) => statementsApi.month(month, signal),
  });
  const statement = state.data?.statement ?? null;
  const rows = useQuery({
    ...SENSITIVE,
    queryKey: [
      ...statementKey(month),
      'rows',
      statement?.id,
      statement?.revision,
      filter,
    ],
    queryFn: ({ signal }) =>
      statementsApi.rows(statement?.id ?? '', filter, signal),
    enabled: Boolean(statement),
  });
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: statementKey(month) }),
      cache.invalidateQueries({ queryKey: payrollKey(month) }),
    ]);
  const act = useMutation({
    mutationFn: async (action: () => Promise<unknown>) => action(),
    onSettled: refresh,
  });
  const download = useMutation({
    mutationFn: (s: Statement) => statementsApi.exportXlsx(s.id, s.revision),
    onSuccess: (blob, s) => {
      const kind = s.status === 'CLOSED' ? 'final' : 'draft';
      saveBlob(
        blob,
        `AdWave_${s.month.slice(0, 7)}_v${String(s.revision).padStart(2, '0')}_${kind}.xlsx`,
      );
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  if (state.error) return <ProtectedError error={state.error} />;
  if (state.isPending) return null;
  const run = state.data.currentRun;
  const actions = statement?.actions ?? state.data.actions;
  const filtered = Boolean(
    filter.employeeId ||
    filter.projectId ||
    filter.projectRoleId ||
    filter.issueCode,
  );

  async function decide(kind: 'APPROVE' | 'CLOSE', s: Statement) {
    const totals = s.totals;
    const ok = await confirm({
      title:
        kind === 'APPROVE'
          ? `Утвердить ведомость за ${monthLabel(s.month)}?`
          : `Закрыть ${monthLabel(s.month)}?`,
      message: [
        `Версия ${String(s.revision)}, сотрудников: ${String(totals?.employees ?? 0)}.`,
        `К выплате по всей ведомости: ${formatMoney(totals?.preliminary ?? '0')}.`,
        `Переносы на будущие месяцы: ${String(s.carryoverCount ?? 0)} на ${formatMoney(totals?.future ?? '0')}.`,
        kind === 'APPROVE'
          ? 'Утверждается вся ведомость целиком, а не видимые строки.'
          : 'Месяц станет только для чтения, переносы закрепятся. Исправления — поправкой в открытом месяце.',
        filtered
          ? 'Внимание: на экране применён фильтр — действие всё равно относится ко всей ведомости.'
          : '',
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: kind === 'APPROVE' ? 'Утвердить' : 'Закрыть месяц',
      danger: kind === 'CLOSE',
    });
    if (!ok) return;
    const key = keyFor(kind, s.revision);
    await act.mutateAsync(() =>
      kind === 'APPROVE'
        ? statementsApi.approve(s.id, s.revision, key)
        : statementsApi.close(s.id, s.revision, key),
    );
    toast.success(kind === 'APPROVE' ? 'Ведомость утверждена' : 'Месяц закрыт');
  }

  const columns: Column<StatementRow>[] = [
    {
      key: 'employee',
      header: 'Сотрудник',
      render: (row) => (
        <>
          <StatementRowDetails row={row} />
          {!row.complete && (
            <div className="muted-line">
              Предварительно, есть неполные данные
            </div>
          )}
        </>
      ),
    },
    {
      key: 'parts',
      header: 'Части месяца',
      align: 'end',
      render: (r) => formatMoney(r.newParts),
    },
    {
      key: 'salary',
      header: 'Оклад',
      align: 'end',
      render: (r) => formatMoney(r.salary),
    },
    {
      key: 'adj',
      header: 'Штрафы и поправки',
      align: 'end',
      render: (r) => formatMoney(sum([r.adjustments, `-${r.penalties}`])),
    },
    {
      key: 'incoming',
      header: 'Входящий остаток',
      align: 'end',
      render: (r) => formatMoney(r.incoming),
    },
    {
      key: 'pay',
      header: 'К выплате',
      align: 'end',
      render: (r) => <strong>{formatMoney(r.preliminary)}</strong>,
    },
    {
      key: 'future',
      header: 'На будущие месяцы',
      align: 'end',
      render: (r) => formatMoney(r.future),
    },
  ];

  const employees = rows.data?.items ?? [];
  const issueCodes = [...new Set(statement?.issues.map((i) => i.code) ?? [])];

  return (
    <div>
      <div className="filter-bar">
        <div className="button-row">
          {actions.includes('FORM') && (
            <Button
              variant={statement ? 'secondary' : 'primary'}
              loading={act.isPending}
              disabled={!run}
              onClick={() => {
                void act.mutateAsync(() => statementsApi.form(month, run?.id));
              }}
            >
              {statement ? 'Обновить из расчёта' : 'Сформировать из расчёта'}
            </Button>
          )}
          {statement && actions.includes('SUBMIT') && (
            <Button
              loading={act.isPending}
              onClick={() => {
                void act.mutateAsync(() =>
                  statementsApi.submit(statement.id, statement.revision),
                );
              }}
            >
              Передать на проверку
            </Button>
          )}
          {statement && actions.includes('RETURN') && (
            <Button
              variant="secondary"
              onClick={() => {
                setReturning(true);
              }}
            >
              Вернуть на доработку
            </Button>
          )}
          {statement && actions.includes('APPROVE') && (
            <Button
              loading={act.isPending}
              onClick={() => {
                void decide('APPROVE', statement);
              }}
            >
              Утвердить ведомость
            </Button>
          )}
          {statement && actions.includes('CLOSE') && (
            <Button
              variant="danger"
              loading={act.isPending}
              onClick={() => {
                void decide('CLOSE', statement);
              }}
            >
              Закрыть месяц
            </Button>
          )}
          {statement && actions.includes('EXPORT') && (
            <Button
              variant="ghost"
              loading={download.isPending}
              onClick={() => {
                download.mutate(statement);
              }}
            >
              Выгрузить в Excel
            </Button>
          )}
        </div>
      </div>
      <ErrorBanner error={act.error} />
      {act.error && (
        <p className="hint">
          Если данные изменились, обновите экран и проверьте изменения.{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => void refresh()}
          >
            Обновить
          </button>
        </p>
      )}
      {!statement ? (
        <EmptyState
          title="Ведомости за месяц пока нет"
          description={
            run
              ? 'Сформируйте ведомость из расчёта: суммы берутся из него без пересчёта.'
              : 'Сначала рассчитайте месяц на вкладке «Расчёт».'
          }
        />
      ) : (
        <>
          <StatementHeader statement={statement} />
          {(statement.status === 'APPROVED' ||
            statement.status === 'CLOSED') && (
            <Discrepancies statement={statement} onSaved={refresh} />
          )}
          {statement.revision > 1 && (
            <p className="hint">
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setShowChanges((v) => !v);
                }}
              >
                {showChanges ? 'Скрыть' : 'Показать'} изменения версии{' '}
                {statement.revision} относительно {statement.revision - 1}
              </button>
            </p>
          )}
          {showChanges && (
            <StatementChangesView
              id={statement.id}
              revision={statement.revision}
            />
          )}
          {statement.totals && (
            <div className="filter-bar">
              <Select
                aria-label="Сотрудник"
                value={filter.employeeId ?? ''}
                onChange={(employeeId) => {
                  setFilter({
                    ...filter,
                    employeeId: employeeId || undefined,
                    page: 1,
                  });
                }}
                options={[
                  { value: '', label: 'Все сотрудники' },
                  ...employees.map((e) => ({
                    value: e.employeeId,
                    label: e.employeeName,
                  })),
                ]}
              />
              {issueCodes.length > 0 && (
                <Select
                  aria-label="Причина"
                  value={filter.issueCode ?? ''}
                  onChange={(issueCode) => {
                    setFilter({
                      ...filter,
                      issueCode: issueCode || undefined,
                      page: 1,
                    });
                  }}
                  options={[
                    { value: '', label: 'Все причины' },
                    ...issueCodes.map((code) => ({
                      value: code,
                      label: issueLabel(code),
                    })),
                  ]}
                />
              )}
              {filtered && rows.data && (
                <span className="muted-line">
                  К выплате по отбору:{' '}
                  {formatMoney(rows.data.selectedPreliminary)} — не итог
                  ведомости
                </span>
              )}
            </div>
          )}
          <DataTable
            label="Ведомость AdWave по сотрудникам"
            columns={columns}
            rows={employees}
            rowKey={(r) => r.employeeId}
            loading={rows.isPending}
            empty={<EmptyState title="В ведомости нет сотрудников" />}
          />
          <StatementHistory statement={statement} />
        </>
      )}
      {returning && statement && (
        <ReturnModal
          onClose={() => {
            setReturning(false);
          }}
          onSubmit={async (reason) => {
            await act.mutateAsync(() =>
              statementsApi.returnToDraft(
                statement.id,
                statement.revision,
                reason,
              ),
            );
            toast.success('Ведомость возвращена на доработку');
          }}
        />
      )}
    </div>
  );
}

function StatementHeader({ statement: s }: { statement: Statement }) {
  const t = s.totals;
  return (
    <section className="payroll-summary" aria-label="Ведомость">
      <div className="payroll-summary-head">
        <StatusBadge tone={TONE[s.status] ?? 'neutral'}>
          {STATEMENT_STATUS[s.status] ?? s.status}
        </StatusBadge>
        {s.needsRecalculation && (
          <StatusBadge tone="warning">Нужен пересчёт</StatusBadge>
        )}
        <span className="muted-line">
          {s.directionName} · версия {s.revision}
          {s.preparedAt &&
            ` · сформирована ${formatDateTime(s.preparedAt)}${s.preparedByName ? `, ${s.preparedByName}` : ''}`}
        </span>
      </div>
      {s.status === 'CLOSED' && s.closedAt && (
        <p className="hint">
          Месяц закрыт {formatDateTime(s.closedAt)}
          {s.closedByName && `, ${s.closedByName}`}. Доступны просмотр и
          выгрузка; исправление — поправкой в открытом месяце.
        </p>
      )}
      {s.status === 'APPROVED' && s.approvedAt && (
        <p className="hint">
          Утверждена {formatDateTime(s.approvedAt)}
          {s.approvedByName && `, ${s.approvedByName}`}.
        </p>
      )}
      {t ? (
        <dl className="detail-grid">
          <Total label="К выплате по ведомости" value={t.preliminary} strong />
          <Total label="Итог месяца" value={t.monthTotal} />
          <Total label="Новые части" value={t.newParts} />
          <Total label="Оклады" value={t.salaries} />
          <Total label="Штрафы" value={t.penalties} />
          <Total label="Поправки" value={t.adjustments} />
          <Total label="Входящий остаток" value={t.incoming} />
          <Total label="На будущие месяцы" value={t.future} />
          <div>
            <dt>Сотрудников / проблемных строк</dt>
            <dd>
              {t.employees} / {s.problemRows ?? 0}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="hint">
          Видна только ваша строка: итоги ведомости скрыты.
        </p>
      )}
      {s.blockers.length > 0 && (
        <div className="hint is-warning">
          <strong>Утвердить пока нельзя:</strong>
          <ul className="plain-list">
            {s.blockers.map((b) => (
              <li key={b}>{BLOCKER[b] ?? b}</li>
            ))}
          </ul>
        </div>
      )}
      {s.issues.length > 0 && (
        <Issues issues={s.issues} title="Замечания расчёта" />
      )}
    </section>
  );
}

function StatementHistory({ statement }: { statement: Statement }) {
  if (statement.events.length === 0) return null;
  return (
    <details className="disclosure">
      <summary>История ведомости</summary>
      <ul className="plain-list">
        {statement.events.map((e, i) => (
          <li key={`${e.createdAt}-${String(i)}`}>
            <span>
              {formatDateTime(e.createdAt)} · {e.actorName} · версия{' '}
              {e.revision}:{' '}
              {e.fromStatus
                ? `${STATEMENT_STATUS[e.fromStatus] ?? e.fromStatus} → `
                : ''}
              {STATEMENT_STATUS[e.toStatus] ?? e.toStatus}
            </span>
            {e.reason && <span className="muted-line">{e.reason}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Total({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {strong ? <strong>{formatMoney(value)}</strong> : formatMoney(value)}
      </dd>
    </div>
  );
}

const monthLabel = (month: string) => formatDate(month).slice(3);
