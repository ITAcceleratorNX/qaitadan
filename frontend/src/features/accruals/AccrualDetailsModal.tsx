import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import {
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { AdjustmentModal, BasisModal } from './AccrualActions';
import { accrualsApi } from './api';
import { AccrualAmount, AccrualStatus, Detail, formatMonth } from './format';
import { rateSlices } from './rateSlices';

type Dialog = 'adjust' | 'basis' | undefined;

/**
 * Детализация начисления (ТЗ финансов §7): основание, корректировки и история. Расчёт и
 * журнал приходят только с правом на основания — без него их нет и в ответе API.
 */
export function AccrualDetailsModal({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const { label } = useReferences();
  const [dialog, setDialog] = useState<Dialog>();
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...accrualsApi.key, 'detail', id],
    queryFn: ({ signal }) => accrualsApi.get(id, signal),
  });
  const accrual = query.data;
  const calculation = accrual?.calculation;
  const slices = rateSlices(calculation?.breakdown);
  const canConfirmBasis =
    can('accrual.approve') &&
    accrual?.kind === 'PROJECT_RATE' &&
    accrual.status === 'DRAFT' &&
    calculation?.basisConfirmedAt === null;
  const canAdjust =
    can('accrual.adjust') &&
    accrual?.status === 'APPROVED' &&
    accrual.kind !== 'ADJUSTMENT';
  const close = () => {
    setDialog(undefined);
  };

  return (
    <Modal title="Начисление" onClose={onClose}>
      {query.isPending ? (
        <Loading />
      ) : !accrual ? (
        <ProtectedError error={query.error} />
      ) : (
        <>
          <div className="card-meta">
            <AccrualStatus status={accrual.status} />{' '}
            {label('accrualKind', accrual.kind)}
          </div>
          <dl className="detail-grid">
            <Detail label="Сотрудник">{accrual.employeeName}</Detail>
            <Detail label="Проект">{accrual.projectName ?? '—'}</Detail>
            <Detail label="Месяц">{formatMonth(accrual.accrualMonth)}</Detail>
            <Detail label="Сумма">
              <AccrualAmount accrual={accrual} />
            </Detail>
            {accrual.currency !== 'KZT' && accrual.amountKzt && (
              <Detail label="В тенге">{formatMoney(accrual.amountKzt)}</Detail>
            )}
            {accrual.adjustments.length > 0 && accrual.adjustedAmount && (
              <Detail label="С корректировками">
                {formatMoney(accrual.adjustedAmount, accrual.currency)}
              </Detail>
            )}
          </dl>

          {calculation && (
            <section aria-label="Расчёт">
              <h3>Основание</h3>
              <dl className="detail-grid">
                {accrual.basis?.scheme && (
                  <Detail label="Схема оплаты">
                    {label('paymentScheme', accrual.basis.scheme)}
                  </Detail>
                )}
                {calculation.factor !== null && (
                  <Detail label="Доля месяца">
                    {calculation.workingDays !== null
                      ? `${String(calculation.workingDays)} из ${String(calculation.monthWorkingDays)} раб. дней`
                      : calculation.factor}
                  </Detail>
                )}
                {slices.length > 1 && (
                  <Detail label="Доля месяца">
                    {slices.map((slice) => (
                      <div key={slice.from}>
                        {formatDate(slice.from)} — {formatDate(slice.to)}:{' '}
                        {slice.workingDays} из {slice.sliceWorkingDays} раб.
                        дней
                      </div>
                    ))}
                  </Detail>
                )}
                {calculation.quantity !== null && (
                  <Detail label="Объём">{calculation.quantity}</Detail>
                )}
                {calculation.comment && (
                  <Detail label="Комментарий">{calculation.comment}</Detail>
                )}
                {calculation.basisConfirmedAt && (
                  <Detail label="Основание подтверждено">
                    {formatDateTime(calculation.basisConfirmedAt)}
                  </Detail>
                )}
                {calculation.approvedAt && (
                  <Detail label="Подтверждено">
                    {formatDateTime(calculation.approvedAt)}
                  </Detail>
                )}
              </dl>
            </section>
          )}

          {accrual.adjustments.length > 0 && (
            <section aria-label="Корректировки">
              <h3>Корректировки</h3>
              <ul>
                {accrual.adjustments.map((line) => (
                  <li key={line.id}>
                    {formatMonth(line.accrualMonth)}:{' '}
                    <AccrualAmount accrual={line} />{' '}
                    <AccrualStatus status={line.status} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {accrual.history && accrual.history.length > 0 && (
            <section aria-label="История">
              <h3>История</h3>
              <ul>
                {accrual.history.map((entry) => (
                  <li key={entry.id}>
                    {formatDateTime(entry.occurredAt)} —{' '}
                    {label('auditAction', entry.action)}
                    {entry.reason && `: ${entry.reason}`}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="button-row">
            {canConfirmBasis && (
              <Button
                size="sm"
                onClick={() => {
                  setDialog('basis');
                }}
              >
                Подтвердить основание
              </Button>
            )}
            {canAdjust && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDialog('adjust');
                }}
              >
                Корректировка
              </Button>
            )}
          </div>
          {dialog === 'adjust' && (
            <AdjustmentModal accrual={accrual} onClose={close} />
          )}
          {dialog === 'basis' && (
            <BasisModal accrual={accrual} onClose={close} />
          )}
        </>
      )}
    </Modal>
  );
}
