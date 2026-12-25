import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueries } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { Modal } from '../../../shared/ui/Modal';
import { formatDate, today } from '../../../shared/lib/format';
import { addDays } from '../../../shared/lib/days';
import { useEditedVersion } from '../../../shared/lib/editedVersion';
import { useRequestKey } from '../../../shared/lib/requestKey';
import {
  DateField,
  DecimalField,
  Form,
  SelectField,
  TextAreaField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { paymentTermsApi } from '../../compensation/api';
import { amountsText, scopeText } from '../../compensation/format';
import { PayRulesFields } from '../../rates/PayRulesFields';
import { initialPayRules } from '../../rates/payRules';
import { useReferences } from '../../references/ReferencesContext';
import {
  individualTermBody,
  paymentTermSchemaFrom,
  type PaymentTermForm,
} from '../schema';
import { teamApi, type TeamRow } from '../teamApi';
import { AssignmentActions } from './AssignmentActions';
import { pinnedTermText } from './assignmentChanges';
import { useRefreshTeam } from './useRefreshTeam';

/** Последняя смена условий: раньше неё ставку не меняют, прошлые отрезки остаются. */
const lastChange = (row: TeamRow) =>
  row.paymentTermSegments?.at(-1)?.validFrom ?? row.validFrom;
/** Ставку согласовали впервые — с начала; новую ставку предлагаем с сегодняшнего дня. */
const suggestedDate = (row: TeamRow) => {
  const last = lastChange(row);
  const day = today();
  return row.paymentTermSegments?.at(-1)?.paymentTerm && day > last
    ? day
    : last;
};

/** Какие условия действовали в каждой части участия. */
function TermSegments({ row }: { row: TeamRow }) {
  const { label } = useReferences();
  const segments = row.paymentTermSegments ?? [];
  if (segments.length < 2) return null;
  return (
    <ul className="plain-list" aria-label="Условия по датам">
      {segments.map(({ validFrom, validTo, paymentTerm }) => (
        <li key={validFrom} className="muted-line">
          {formatDate(validFrom)}
          {validTo
            ? ` — ${formatDate(addDays(validTo, -1))}`
            : ' и дальше'}: {pinnedTermText(paymentTerm, label)}
        </li>
      ))}
    </ul>
  );
}

/**
 * Условия оплаты участника (ADR-27 D5, ADR-35 п. 4): условия сотрудника на выбранную дату,
 * его индивидуальная ставка или новая. Часть участия до этой даты и новые версии
 * справочника закреплённое не меняют.
 */
export function PaymentTermModal({
  row,
  onClose,
}: {
  row: TeamRow;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const { label } = useReferences();
  const key = paymentTermsApi.key(row.employeeId);
  const earliest = lastChange(row);
  const requestKey = useRequestKey();
  const edit = useEditedVersion(row);
  const form = useForm<PaymentTermForm>({
    resolver: zodResolver(paymentTermSchemaFrom(earliest)),
    defaultValues: {
      mode: 'pick',
      validFrom: suggestedDate(row),
      paymentTermId: row.paymentTermSegments?.at(-1)?.paymentTerm?.id ?? '',
      scheme: 'FIXED',
      ...initialPayRules(),
      amount: '',
      comment: '',
      reason: '',
    },
  });
  const [mode, scheme, validFrom] = useWatch({
    control: form.control,
    name: ['mode', 'scheme', 'validFrom'],
  });
  // Пока дату не ввели до конца, список остаётся на дату последней смены
  const day = validFrom >= earliest ? validFrom : earliest;
  const [base, own] = useQueries({
    queries: [
      {
        queryKey: [...key, 'on', day],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          paymentTermsApi.list(
            row.employeeId,
            { date: day },
            { page: 1, limit: 100 },
            signal,
          ),
      },
      {
        queryKey: [...key, 'assignment', row.id],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          paymentTermsApi.forAssignment(row.employeeId, row.id, signal),
      },
    ],
  });
  const save = useMutation({
    mutationFn: async (values: PaymentTermForm) => {
      let termId = values.paymentTermId || null;
      if (values.mode === 'individual') {
        // Ставка сохранилась, а выбрать её не вышло: повтор вернёт её же, а не вторую
        const term = individualTermBody(values, row.id);
        const { id } = await paymentTermsApi.create(row.employeeId, {
          ...term,
          idempotencyKey: requestKey(term),
        });
        termId = id;
      }
      return teamApi.paymentTerm(row.id, {
        version: edit.base.version,
        paymentTermId: termId,
        validFrom: values.validFrom,
        reason: values.reason.trim(),
      });
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Условия оплаты сохранены');
      onClose();
    },
    onError: () => refresh(),
  });
  const option = (
    term: NonNullable<typeof base.data>['items'][number],
    prefix = '',
  ) => ({
    value: term.id,
    label:
      prefix +
      `${amountsText(term) || label('paymentScheme', term.scheme)} · ${scopeText(term)}`,
  });
  return (
    <Modal title={`Ставка: ${row.employeeName}`} onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TermSegments row={row} />
        <DateField
          control={form.control}
          name="validFrom"
          label="Действует с"
          min={earliest}
          required
        />
        {day > earliest && (
          <p className="hint">
            До {formatDate(addDays(day, -1))} включительно остаются прежние
            условия.
          </p>
        )}
        <SelectField
          control={form.control}
          name="mode"
          label="Как задать"
          required
          options={[
            { value: 'pick', label: 'Выбрать из условий сотрудника' },
            { value: 'individual', label: 'Новая индивидуальная ставка' },
          ]}
        />
        {mode === 'pick' ? (
          <SelectField
            control={form.control}
            name="paymentTermId"
            label="Условия оплаты"
            placeholder="Не согласована"
            options={[
              { value: '', label: 'Не согласована' },
              ...(own.data?.items ?? []).map((term) =>
                option(term, 'Индивидуальная · '),
              ),
              ...(base.data?.items ?? []).map((term) => option(term)),
            ]}
          />
        ) : (
          <>
            <SelectField
              control={form.control}
              name="scheme"
              label="Схема"
              required
              options={(['FIXED', 'PER_PROJECT', 'MANUAL'] as const).map(
                (value) => ({ value, label: label('paymentScheme', value) }),
              )}
            />
            {scheme !== 'MANUAL' && (
              <DecimalField
                control={form.control}
                name="amount"
                label={scheme === 'FIXED' ? 'Оклад' : 'За проект'}
                required
              />
            )}
            <PayRulesFields />
            <TextAreaField
              control={form.control}
              name="comment"
              label="Как считается"
              required={scheme === 'MANUAL'}
              maxLength={500}
            />
          </>
        )}
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание"
          required
          maxLength={1000}
        />
        <AssignmentActions
          row={row}
          edit={edit}
          save={save}
          onCancel={onClose}
        />
      </Form>
    </Modal>
  );
}
