import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../../shared/ui/Modal';
import {
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { paymentTermsApi } from '../../compensation/api';
import { scopeText } from '../../compensation/format';
import { useReferences } from '../../references/ReferencesContext';
import { paymentTermSchema, type PaymentTermForm } from '../schema';
import { teamApi, type TeamRow } from '../teamApi';
import { useRefreshTeam } from './useRefreshTeam';

/**
 * Выбор условий оплаты участника (ADR-27 D5): из условий сотрудника, действующих на
 * начало назначения. Новые версии справочника выбранное значение не меняют.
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
  const terms = useQuery({
    queryKey: [...paymentTermsApi.key(row.employeeId), 'on', row.validFrom],
    queryFn: ({ signal }) =>
      paymentTermsApi.list(
        row.employeeId,
        row.validFrom,
        { page: 1, limit: 100 },
        signal,
      ),
  });
  const form = useForm<PaymentTermForm>({
    resolver: zodResolver(paymentTermSchema),
    defaultValues: { paymentTermId: row.paymentTerm?.id ?? '', reason: '' },
  });
  const save = useMutation({
    mutationFn: (values: PaymentTermForm) =>
      teamApi.paymentTerm(
        row.id,
        row.version,
        values.paymentTermId || null,
        values.reason.trim(),
      ),
    onSuccess: async () => {
      await refresh();
      toast.success('Условия оплаты сохранены');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title={`Ставка: ${row.employeeName}`} onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="paymentTermId"
          label="Условия оплаты"
          placeholder="Не согласована"
          options={[
            { value: '', label: 'Не согласована' },
            ...(terms.data?.items ?? []).map((term) => ({
              value: term.id,
              label: `${label('paymentScheme', term.scheme)} · ${scopeText(term)}`,
            })),
          ]}
        />
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание"
          required
          maxLength={1000}
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить" />
      </Form>
    </Modal>
  );
}
