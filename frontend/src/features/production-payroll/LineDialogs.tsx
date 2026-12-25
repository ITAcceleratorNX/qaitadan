import { useToast } from '../../shared/ui/Toast';
import { ReasonModal } from '../accruals/ReasonModal';
import { AdjustmentDialog } from './AdjustmentDialog';
import { productionPayrollApi, type Line, type Recipient } from './api';
import { CommissionDialog } from './CommissionDialog';
import type { LineDialog } from './lineFix';
import { SalaryDialog } from './SalaryDialog';
import { useRefreshPayroll } from './usePayrollMonth';

/** Диалог строки расчёта: поправка, её снятие, оклад за месяц или факты комиссии. */
export function LineDialogs({
  kind,
  line,
  month,
  isMonthOpen,
  directionId,
  recipient,
  onClose,
}: {
  kind: LineDialog;
  line: Line;
  month: string;
  isMonthOpen: boolean;
  directionId: string;
  recipient: Recipient;
  onClose: () => void;
}) {
  switch (kind) {
    case 'salary':
      return (
        <SalaryDialog
          employeeId={line.recipient.id}
          month={month}
          onClose={onClose}
        />
      );
    case 'commission':
      return line.period ? (
        <CommissionDialog periodId={line.period.id} onClose={onClose} />
      ) : null;
    case 'cancel':
      return <CancelAdjustment line={line} onClose={onClose} />;
    case 'adjust':
      return (
        <AdjustmentDialog
          directionId={directionId}
          month={month}
          isMonthOpen={isMonthOpen}
          target={{
            id: recipient.employeeId,
            name: recipient.employeeName,
            total: recipient.total,
            line,
          }}
          onClose={onClose}
        />
      );
  }
}

function CancelAdjustment({
  line: { accrualId, accrualVersion },
  onClose,
}: {
  line: Line;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshPayroll();
  if (accrualId === null || accrualVersion === null) return null;
  return (
    <ReasonModal
      title="Снять поправку"
      hint="Поправка перестанет входить в сумму месяца, но останется в истории начислений."
      submitLabel="Снять"
      onSubmit={async (reason) => {
        await productionPayrollApi.cancelAdjustment(accrualId, {
          version: accrualVersion,
          reason,
        });
        await refresh();
        toast.success('Поправка снята. Начисления обновляются');
      }}
      onClose={onClose}
    />
  );
}
