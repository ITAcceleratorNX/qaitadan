import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatMoney } from '../../shared/lib/format';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState, StatusBadge, type Tone } from '../../shared/ui/Feedback';
import { Modal } from '../../shared/ui/Modal';
import { useToast } from '../../shared/ui/Toast';
import { useReferences } from '../references/ReferencesContext';
import {
  accrualsApi,
  periodsApi,
  type Calculation,
  type CalculationItem,
} from './api';
import { formatMonth } from './format';

const OUTCOMES: Record<CalculationItem['outcome'], [string, Tone]> = {
  NEW: ['Новая', 'info'],
  CHANGED: ['Пересчитана', 'warning'],
  UNCHANGED: ['Без изменений', 'neutral'],
  DIVERGES: ['Расходится с подтверждённой', 'danger'],
  STALE: ['Будет отменена', 'neutral'],
};

const money = (value: string | null, currency: string | null) =>
  value === null ? '—' : formatMoney(value, currency ?? 'KZT');

/**
 * Предпросмотр расчёта окладов и проектных ставок (ТЗ финансов §7): что изменится, до
 * записи. «Рассчитать» создаёт и пересчитывает черновики, повтор безопасен.
 */
export function PreviewModal({
  preview,
  canCalculate,
  onClose,
}: {
  preview: Calculation;
  canCalculate: boolean;
  onClose: () => void;
}) {
  const { label } = useReferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const calculate = useMutation({
    mutationFn: () => periodsApi.calculate(preview.month),
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: periodsApi.key }),
        queryClient.invalidateQueries({ queryKey: accrualsApi.key }),
      ]);
      toast.success(
        `Расчёт выполнен: новых ${String(result.summary.new)}, пересчитано ${String(result.summary.changed)}`,
      );
      onClose();
    },
  });
  const { summary } = preview;
  const changes = preview.items.filter((item) => item.outcome !== 'UNCHANGED');
  return (
    <Modal
      title={`Предпросмотр: ${formatMonth(preview.month)}`}
      onClose={onClose}
    >
      <p className="hint">
        Новых {summary.new}, пересчитано {summary.changed}, без изменений{' '}
        {summary.unchanged}, требуют уточнения {summary.blocked}, расходятся с
        подтверждёнными {summary.diverges}, будут отменены {summary.stale}.
        Подтверждённые строки расчёт не меняет: их исправляют корректировкой.
      </p>
      <DataTable
        label="Изменения расчёта"
        rows={changes}
        rowKey={(item) => item.idempotencyKey}
        empty={
          <EmptyState
            title="Изменений нет"
            description="Повторный расчёт ничего не изменит."
          />
        }
        columns={[
          {
            key: 'outcome',
            header: 'Что будет',
            render: (item) => {
              const [text, tone] = OUTCOMES[item.outcome];
              return <StatusBadge tone={tone}>{text}</StatusBadge>;
            },
          },
          {
            key: 'employee',
            header: 'Сотрудник',
            render: (item) => item.employeeName ?? '—',
          },
          {
            key: 'kind',
            header: 'Вид',
            render: (item) => label('accrualKind', item.kind),
          },
          {
            key: 'stored',
            header: 'Было',
            align: 'end',
            render: (item) => money(item.storedAmount, item.currency),
          },
          {
            key: 'amount',
            header: 'Станет',
            align: 'end',
            render: (item) =>
              item.blockerCode ? (
                <span className="hint">
                  {label('accrualBlocker', item.blockerCode)}
                </span>
              ) : (
                money(item.amount, item.currency)
              ),
          },
        ]}
      />
      <ErrorBanner error={calculate.error} />
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Закрыть
        </Button>
        {canCalculate && (
          <Button
            loading={calculate.isPending}
            onClick={() => {
              calculate.mutate();
            }}
          >
            Рассчитать
          </Button>
        )}
      </div>
    </Modal>
  );
}
