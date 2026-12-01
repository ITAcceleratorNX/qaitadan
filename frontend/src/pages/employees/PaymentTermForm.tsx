import { useState } from 'react';
import {
  correctPaymentTerm,
  createPaymentTerm,
  type PaymentTerm,
} from '../../api/employees';
import {
  DecimalField,
  FieldRow,
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
} from '../../components/fields';
import { today } from '../../format';
import { useSubmit } from '../../hooks/useSubmit';
import { selectable, useReferences } from '../../references/ReferencesContext';

type AmountField = 'fixedAmount' | 'perProjectAmount' | 'unitRate';

/** Какие суммы спросить; набор полей проверяет backend. */
const AMOUNTS: Record<string, AmountField[]> = {
  FIXED: ['fixedAmount'],
  PER_PROJECT: ['perProjectAmount'],
  FIXED_PLUS_PER_PROJECT: ['fixedAmount', 'perProjectAmount'],
  PER_UNIT: ['unitRate'],
  MANUAL: ['fixedAmount'],
};

const AMOUNT_LABELS: Record<AmountField, string> = {
  fixedAmount: 'Сумма в месяц',
  perProjectAmount: 'Сумма за проект',
  unitRate: 'Сумма за единицу работы',
};

const CURRENCIES = ['KZT', 'USD', 'EUR', 'RUB'];

type PaymentTermFormProps = {
  employeeId: string;
  /** null — новые условия, иначе исправление */
  term: PaymentTerm | null;
  onClose: () => void;
  onSaved: () => void;
};

export function PaymentTermForm({
  employeeId,
  term,
  onClose,
  onSaved,
}: PaymentTermFormProps) {
  const { options, workUnits } = useReferences();
  const [form, setForm] = useState({
    scheme: term?.scheme ?? 'FIXED',
    fixedAmount: term?.fixedAmount ?? '',
    perProjectAmount: term?.perProjectAmount ?? '',
    unitRate: term?.unitRate ?? '',
    workUnitId: term?.workUnit?.id ?? '',
    currency: term?.currency ?? 'KZT',
    comment: term?.comment ?? '',
    validFrom: term?.validFrom ?? today(),
  });
  const change = (patch: Partial<typeof form>) =>
    setForm((current) => ({ ...current, ...patch }));

  const isManual = form.scheme === 'MANUAL';
  const isPerUnit = form.scheme === 'PER_UNIT';
  const amounts = AMOUNTS[form.scheme] ?? [];

  const { error, saving, onSubmit } = useSubmit(async () => {
    const body = {
      scheme: form.scheme,
      // Только поля этой схемы: остальные могли остаться от прежней
      ...Object.fromEntries(amounts.map((name) => [name, form[name] || null])),
      workUnitId: isPerUnit ? form.workUnitId || null : null,
      currency: form.currency,
      comment: form.comment || null,
    };
    if (term) {
      await correctPaymentTerm(employeeId, term.id, body);
    } else {
      await createPaymentTerm(employeeId, {
        ...body,
        validFrom: form.validFrom,
      });
    }
    onSaved();
  });

  return (
    <form onSubmit={onSubmit}>
      <p className="hint">
        {term
          ? 'Исправляйте только ошибки: прежние значения останутся в журнале. Если условия изменились с новой даты, добавьте новые.'
          : 'Прежние условия закончатся накануне выбранной даты.'}
      </p>
      <FieldRow>
        <SelectField
          label="Как платим"
          required
          value={form.scheme}
          options={options('paymentScheme')}
          onChange={(scheme) => change({ scheme })}
        />
        <TextField
          label="Действуют с"
          type="date"
          required
          disabled={term !== null}
          value={form.validFrom}
          onChange={(validFrom) => change({ validFrom })}
        />
      </FieldRow>
      {amounts.map((name) => (
        <DecimalField
          key={name}
          label={isManual ? 'Справочная сумма' : AMOUNT_LABELS[name]}
          required={!isManual}
          value={form[name]}
          onChange={(value) => change({ [name]: value })}
        />
      ))}
      <FieldRow>
        <SelectField
          label="Валюта"
          required
          value={form.currency}
          options={[...new Set([...CURRENCIES, form.currency])].map((code) => ({
            value: code,
            label: code,
          }))}
          onChange={(currency) => change({ currency })}
        />
        {isPerUnit && (
          <SelectField
            label="Единица работы"
            required
            value={form.workUnitId}
            options={selectable(
              workUnits,
              term?.workUnit?.id,
              'Выберите единицу',
            )}
            onChange={(workUnitId) => change({ workUnitId })}
          />
        )}
      </FieldRow>
      <TextAreaField
        label={isManual ? 'За что платим и как считаем' : 'Комментарий'}
        required={isManual}
        maxLength={500}
        value={form.comment}
        onChange={(comment) => change({ comment })}
      />
      <FormActions error={error} saving={saving} onCancel={onClose} />
    </form>
  );
}
