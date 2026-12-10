import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { PaymentTermResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  DateField,
  Form,
  FormActions,
  TextAreaField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { useReferences } from '../references/ReferencesContext';
import { paymentTermsApi } from './api';
import { scopeText } from './format';
import {
  isSalary,
  termBody,
  versionSchemaFor,
  versionValues,
  type Scheme,
  type TermValuesForm,
} from './schema';
import { TermFields } from './TermFields';

const TEXT = {
  version: {
    title: 'Новая версия условий',
    hint: 'Текущая версия закончится накануне выбранной даты и останется в истории.',
    done: 'Новая версия условий сохранена',
  },
  correct: {
    title: 'Исправление условий',
    hint: 'Исправленная версия начнёт действовать с сегодняшнего дня (не раньше следующего дня после начала текущей). Прежние суммы и начисления по ним сохранятся в истории.',
    done: 'Условия исправлены',
  },
} as const;

/**
 * Новая версия той же области оплаты или исправление ошибки: прежняя версия
 * не переписывается. Компонент оплаты (оклад, за проект, сдельная, ручная) и
 * единица работы сохраняются.
 */
export function TermVersionModal({
  term,
  mode,
  onClose,
}: {
  term: PaymentTermResponse;
  mode: 'version' | 'correct';
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { label, workUnits } = useReferences();
  const form = useForm<TermValuesForm>({
    resolver: zodResolver(versionSchemaFor(term, mode, workUnits)),
    defaultValues: versionValues(term, mode),
  });
  const save = useMutation({
    mutationFn: (values: TermValuesForm) => {
      const body = termBody(values, term.currency);
      return mode === 'version'
        ? paymentTermsApi.newVersion(term.employeeId, term.id, {
            ...body,
            validFrom: values.validFrom,
          })
        : paymentTermsApi.correct(term.employeeId, term.id, body);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: paymentTermsApi.key(term.employeeId),
      });
      toast.success(TEXT[mode].done);
      onClose();
    },
  });
  const schemes: Scheme[] = isSalary(term.scheme)
    ? ['FIXED', 'FIXED_PLUS_PER_PROJECT']
    : [term.scheme];

  return (
    <Modal title={TEXT[mode].title} onClose={onClose}>
      <p className="hint">
        {scopeText(term)} · {label('paymentScheme', term.scheme)}.{' '}
        {TEXT[mode].hint}
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TermFields schemes={schemes} lockedWorkUnitId={term.workUnit?.id} />
        {mode === 'version' && (
          <DateField
            control={form.control}
            name="validFrom"
            label="Действует с"
            required
          />
        )}
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание"
          required
          maxLength={1000}
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
