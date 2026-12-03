import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import type { PaymentTermResponse } from '../../shared/api/schema';
import {
  DateField,
  DecimalField,
  FieldRow,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { selectable, useReferences } from '../references/ReferencesContext';
import { useToast } from '../../shared/ui/Toast';
import { paymentTermsApi } from './api';
import {
  AMOUNTS,
  paymentTermBody,
  paymentTermSchema,
  paymentTermValues,
  type PaymentTermForm as PaymentTermValues,
} from './schema';

const AMOUNT_LABELS = {
  fixedAmount: 'Сумма в месяц',
  perProjectAmount: 'Сумма за проект',
  unitRate: 'Сумма за единицу работы',
} as const;

const CURRENCIES = ['KZT', 'USD', 'EUR', 'RUB'];

export function PaymentTermForm({
  employeeId,
  term,
  onClose,
}: {
  employeeId: string;
  /** null — новые условия, иначе исправление */
  term: PaymentTermResponse | null;
  onClose: () => void;
}) {
  const { options, workUnits } = useReferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<PaymentTermValues>({
    resolver: zodResolver(paymentTermSchema),
    defaultValues: paymentTermValues(term),
  });
  const { control } = form;
  const [scheme, currency] = useWatch({
    control,
    name: ['scheme', 'currency'],
  });
  const save = useMutation({
    mutationFn: (values: PaymentTermValues) =>
      term
        ? paymentTermsApi.correct(employeeId, term.id, paymentTermBody(values))
        : paymentTermsApi.create(employeeId, {
            ...paymentTermBody(values),
            validFrom: values.validFrom,
          }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: paymentTermsApi.key(employeeId),
      });
      toast.success(term ? 'Условия исправлены' : 'Новые условия сохранены');
      onClose();
    },
  });
  const isManual = scheme === 'MANUAL';

  return (
    <Form form={form} onSubmit={save.mutateAsync}>
      <p className="hint">
        {term
          ? 'Исправляйте только ошибки: прежние значения останутся в журнале. Если условия изменились с новой даты, добавьте новые.'
          : 'Прежние условия закончатся накануне выбранной даты.'}
      </p>
      <FieldRow>
        <SelectField
          control={control}
          name="scheme"
          label="Как платим"
          required
          options={options('paymentScheme')}
        />
        <DateField
          control={control}
          name="validFrom"
          label="Действуют с"
          required
          disabled={term !== null}
        />
      </FieldRow>
      {AMOUNTS[scheme].map((name) => (
        <DecimalField
          key={name}
          control={control}
          name={name}
          label={isManual ? 'Справочная сумма' : AMOUNT_LABELS[name]}
          required={!isManual}
        />
      ))}
      <FieldRow>
        <SelectField
          control={control}
          name="currency"
          label="Валюта"
          required
          options={[...new Set([...CURRENCIES, currency])].map((code) => ({
            value: code,
            label: code,
          }))}
        />
        {scheme === 'PER_UNIT' && (
          <SelectField
            control={control}
            name="workUnitId"
            label="Единица работы"
            required
            options={selectable(
              workUnits,
              term?.workUnit?.id,
              'Выберите единицу',
            )}
          />
        )}
      </FieldRow>
      <TextAreaField
        control={control}
        name="comment"
        label={isManual ? 'За что платим и как считаем' : 'Комментарий'}
        required={isManual}
        maxLength={500}
      />
      <FormActions onCancel={onClose} />
    </Form>
  );
}
