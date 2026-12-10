import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { ContractVersionResponse } from '../../shared/api/schema';
import {
  DateField,
  Form,
  FormActions,
  SelectField,
} from '../../shared/ui/form';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { today } from '../../shared/lib/format';
import { availableTemplates } from './documentRules';
import { DOCUMENTS_KEY, documentsApi } from './api';
import { termsSchema, type TermsValues } from './schema';
import { useRefreshDocuments } from './useRefreshDocuments';
export function ContractTermsModal({
  version,
  onClose,
}: {
  version: ContractVersionResponse;
  onClose: () => void;
}) {
  const refresh = useRefreshDocuments();
  const { can } = useAuth();
  const templates = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'templates'],
    queryFn: ({ signal }) => documentsApi.templates(signal),
    enabled: can('document_templates.read'),
  });
  const form = useForm<TermsValues>({
    resolver: zodResolver(termsSchema),
    defaultValues: {
      startsOn: version.startsOn ?? '',
      endsOn: version.endsOn ?? '',
      templateVersionId: version.templateVersionId ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (values: TermsValues) => {
      if (!version.currency)
        throw new Error('Недостаточно прав для изменения условий');
      const items = version.items.map((i) => {
        if (!i.source || i.unitPrice === undefined)
          throw new Error('Нет доступа к коммерческим позициям');
        return {
          source: i.source,
          serviceId: i.serviceId,
          packageId: i.packageId,
          name: i.name,
          billingType: i.billingType,
          workUnitId: i.workUnitId,
          volume: i.volume,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
        };
      });
      return documentsApi.replace(version.id, version.version, {
        ...values,
        templateVersionId: values.templateVersionId || null,
        currency: version.currency,
        fxRateDate: version.fxRateDate,
        discountAmount: version.discountAmount,
        periodLength: version.periodLength,
        periodUnit: version.periodUnit,
        items,
      });
    },
    onError: refresh,
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <Modal title="Условия редакции договора" onClose={onClose}>
      <ErrorBanner error={templates.error} />
      <p className="hint">
        Цена и объёмы переносятся из согласованного КП. Юридический текст
        адаптируется во внешнем редакторе и загружается файлом.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <DateField
          control={form.control}
          name="startsOn"
          label="Начало проекта"
          required
        />
        <DateField
          control={form.control}
          name="endsOn"
          label="Окончание проекта"
          required
        />
        {can('document_templates.read') && (
          <SelectField
            control={form.control}
            name="templateVersionId"
            label="Версия шаблона"
            placeholder="Шаблон заказчика пока не предоставлен"
            options={availableTemplates(
              templates.data ?? [],
              version.templateVersionId,
              today(),
            ).map((t) => ({
              value: t.id,
              label: `${t.name}, версия ${t.versionNo}`,
            }))}
          />
        )}
        <FormActions onCancel={onClose} submitLabel="Сохранить условия" />
      </Form>
    </Modal>
  );
}
