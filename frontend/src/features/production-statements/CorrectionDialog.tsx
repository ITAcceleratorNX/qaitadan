import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { formatMoney, signedMoney } from '../../shared/lib/format';
import { useRequestKey } from '../../shared/lib/requestKey';
import { requiredText } from '../../shared/lib/schema';
import { Button } from '../../shared/ui/Button';
import { Form, FormActions, TextAreaField } from '../../shared/ui/form';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { useToast } from '../../shared/ui/Toast';
import { formatMonth } from '../accruals/format';
import { useRefreshPayroll } from '../production-payroll/usePayrollMonth';
import { statementsApi, type Discrepancy } from './api';

const schema = z.object({ reason: requiredText(500) });
type CorrectionForm = z.infer<typeof schema>;

/**
 * Поправка к утверждённой ведомости: сумму определяет расхождение, человек пишет только причину.
 * Если такую поправку уже внесли, её связывают, чтобы не заплатить дважды.
 */
export function CorrectionDialog({
  statementId,
  row,
  onClose,
}: {
  statementId: string;
  row: Discrepancy & { difference: string };
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshPayroll();
  const requestKey = useRequestKey();
  const form = useForm<CorrectionForm>({
    resolver: zodResolver(schema),
    defaultValues: { reason: '' },
  });
  const line = { lineKey: row.key, amount: row.difference };
  const done = async (text: string) => {
    await refresh();
    toast.success(text);
    onClose();
  };
  const create = useMutation({
    mutationFn: ({ reason }: CorrectionForm) => {
      const body = {
        ...line,
        month: row.correctionMonth,
        reason: reason.trim(),
      };
      return statementsApi.correct(statementId, {
        ...body,
        idempotencyKey: requestKey(body),
      });
    },
    onSuccess: () => done('Поправка сохранена'),
  });
  const link = useMutation({
    mutationFn: (adjustmentId: string) => {
      const body = { ...line, adjustmentId };
      return statementsApi.linkCorrection(statementId, {
        ...body,
        idempotencyKey: requestKey(body),
      });
    },
    onSuccess: () => done('Поправка связана с расхождением'),
  });
  return (
    <Modal title={`Поправка: ${row.recipient.name}`} onClose={onClose}>
      <p>
        Утверждено {formatMoney(row.approved)}
        {row.calculated !== null &&
          `, по новым данным ${formatMoney(row.calculated)}`}
        . Поправка <strong>{signedMoney(row.difference)}</strong> войдёт в{' '}
        {formatMonth(row.correctionMonth)}, прежняя ведомость не изменится.
      </p>
      {row.candidates.length > 0 && (
        <section className="card-section" aria-label="Уже внесённые поправки">
          <h3>Такая поправка уже есть</h3>
          <p className="hint">
            Свяжите её с расхождением. Новая поправка заплатит эту сумму второй
            раз.
          </p>
          <ErrorBanner error={link.error} />
          <ul className="plain-list">
            {row.candidates.map((candidate) => (
              <li key={candidate.id}>
                <span>
                  {signedMoney(candidate.amount)} ·{' '}
                  {formatMonth(candidate.month)}
                  <small className="muted-line">{candidate.reason}</small>
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={link.isPending}
                  onClick={() => {
                    link.mutate(candidate.id);
                  }}
                >
                  Связать
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Form form={form} onSubmit={create.mutateAsync}>
        <TextAreaField
          control={form.control}
          name="reason"
          label="Причина"
          required
          maxLength={500}
        />
        <FormActions onCancel={onClose} submitLabel="Внести поправку" />
      </Form>
    </Modal>
  );
}
