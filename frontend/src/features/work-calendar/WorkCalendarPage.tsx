import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { formatDate, formatDateTime, today } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { DataTable, RowActions } from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../shared/ui/Feedback';
import {
  ErrorBanner,
  Loading,
  ProtectedError,
} from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { useToast } from '../../shared/ui/Toast';
import { formatMonth } from '../accruals/format';
import { ReasonModal } from '../accruals/ReasonModal';
import { useAuth } from '../auth/AuthContext';
import { calendarApi } from './api';
import { DayModal, type Editing } from './DayModal';

/**
 * Финансы → Настройки → Производственный календарь (ADR-29 D3): рабочие дни месяцев года для
 * пропорции окладов. Подтверждённый месяц фиксирует число рабочих дней для расчёта.
 */
export default function WorkCalendarPage() {
  const { can } = useAuth();
  const canWrite = can('finance.calendar.write');
  const confirm = useConfirm();
  const toast = useToast();
  const queryClient = useQueryClient();
  const current = parseInt(today().slice(0, 4), 10);
  const [year, setYear] = useState(current);
  const [editing, setEditing] = useState<Editing>();
  const [unconfirming, setUnconfirming] = useState<string>();

  const query = useQuery({
    queryKey: [...calendarApi.key, year],
    queryFn: ({ signal }) => calendarApi.year(year, signal),
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: calendarApi.key });
  const confirming = useMutation({
    mutationFn: (month: string) => calendarApi.confirm(month),
    onSuccess: refresh,
    onError: refresh,
  });
  const data = query.data;
  const confirmed = new Set(
    data?.months.filter((m) => m.confirmed).map((m) => m.month.slice(0, 7)),
  );
  const editable = (day: string) => canWrite && !confirmed.has(day.slice(0, 7));

  return (
    <div>
      <div className="filter-bar">
        <Select
          aria-label="Год"
          value={String(year)}
          onChange={(value) => {
            setYear(parseInt(value, 10));
          }}
          options={[current + 1, current, current - 1, current - 2].map(
            (y) => ({
              value: String(y),
              label: String(y),
            }),
          )}
        />
        {canWrite && (
          <Button
            size="sm"
            icon="plus"
            onClick={() => {
              setEditing('new');
            }}
          >
            Добавить исключение
          </Button>
        )}
      </div>
      {query.isPending ? (
        <Loading />
      ) : !data ? (
        <ProtectedError error={query.error} />
      ) : (
        <>
          <ErrorBanner error={confirming.error} />
          <DataTable
            label="Месяцы"
            rows={data.months}
            rowKey={(row) => row.month}
            empty={null}
            columns={[
              {
                key: 'month',
                header: 'Месяц',
                render: (row) => formatMonth(row.month),
              },
              {
                key: 'days',
                header: 'Рабочих дней',
                align: 'end',
                render: (row) =>
                  row.confirmed && row.confirmed.workingDays !== row.workingDays
                    ? `${String(row.confirmed.workingDays)} (по исключениям ${String(row.workingDays)})`
                    : row.workingDays,
              },
              {
                key: 'status',
                header: 'Статус',
                render: (row) =>
                  row.confirmed ? (
                    <StatusBadge tone="success">
                      Подтверждён {formatDateTime(row.confirmed.confirmedAt)}
                    </StatusBadge>
                  ) : (
                    <StatusBadge>Не подтверждён</StatusBadge>
                  ),
              },
            ]}
            actions={
              canWrite
                ? (row) => (
                    <RowActions
                      actions={
                        row.confirmed
                          ? [
                              {
                                label: 'Снять подтверждение',
                                onClick: () => {
                                  setUnconfirming(row.month);
                                },
                              },
                            ]
                          : [
                              {
                                label: 'Подтвердить',
                                onClick: () =>
                                  void (async () => {
                                    if (
                                      !(await confirm({
                                        title: `Подтвердить ${formatMonth(row.month)}?`,
                                        message: `В месяце ${String(row.workingDays)} рабочих дней. По ним будут считаться оклады; исключения месяца станут недоступны для изменения.`,
                                        confirmLabel: 'Подтвердить',
                                      }))
                                    )
                                      return;
                                    await confirming.mutateAsync(row.month);
                                    toast.success('Месяц подтверждён');
                                  })(),
                              },
                            ]
                      }
                    />
                  )
                : undefined
            }
          />
          <section
            className="card-section"
            aria-labelledby="calendar-exceptions"
          >
            <div className="card-section-head">
              <h3 id="calendar-exceptions">Исключения {year}</h3>
            </div>
            <DataTable
              label="Исключения"
              rows={data.exceptions}
              rowKey={(row) => row.day}
              empty={
                <EmptyState
                  title="Исключений нет"
                  description="Все дни года — по обычному графику: рабочие с понедельника по пятницу."
                />
              }
              columns={[
                {
                  key: 'day',
                  header: 'Дата',
                  render: (row) => formatDate(row.day),
                },
                {
                  key: 'kind',
                  header: 'День',
                  render: (row) =>
                    row.isWorking ? (
                      <StatusBadge tone="info">Рабочий</StatusBadge>
                    ) : (
                      <StatusBadge tone="warning">Выходной</StatusBadge>
                    ),
                },
                {
                  key: 'name',
                  header: 'Название',
                  render: (row) => row.name ?? '—',
                },
              ]}
              actions={(row) => (
                <RowActions
                  actions={
                    editable(row.day)
                      ? [
                          {
                            label: 'Изменить',
                            onClick: () => {
                              setEditing({
                                date: row.day,
                                isWorking: row.isWorking,
                                name: row.name ?? '',
                              });
                            },
                          },
                        ]
                      : []
                  }
                />
              )}
            />
          </section>
        </>
      )}
      {editing && (
        <DayModal
          editing={editing}
          year={year}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      )}
      {unconfirming && (
        <ReasonModal
          title={`Снять подтверждение: ${formatMonth(unconfirming)}`}
          hint="Месяц снова можно будет править. Уже подтверждённые начисления не изменятся."
          submitLabel="Снять подтверждение"
          onSubmit={async (reason) => {
            try {
              await calendarApi.unconfirm(unconfirming, reason);
            } finally {
              await refresh();
            }
            toast.success('Подтверждение снято');
          }}
          onClose={() => {
            setUnconfirming(undefined);
          }}
        />
      )}
    </div>
  );
}
