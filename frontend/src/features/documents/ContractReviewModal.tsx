import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { ContractVersionResponse } from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import {
  Form,
  FormActions,
  DateField,
  SelectField,
  TextField,
  TextAreaField,
} from '../../shared/ui/form';
import { Modal } from '../../shared/ui/Modal';
import { DOCUMENTS_KEY, documentsApi } from './api';
import { reviewSchema, type ReviewValues } from './schema';
import { useRefreshDocuments } from './useRefreshDocuments';
export function ContractReviewModal({
  version,
  dealId,
  rejecting = false,
  onClose,
}: {
  version: ContractVersionResponse;
  dealId: string;
  rejecting?: boolean;
  onClose: () => void;
}) {
  const refresh = useRefreshDocuments();
  const files = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'files', dealId],
    queryFn: ({ signal }) => documentsApi.files(dealId, signal),
  });
  const form = useForm<ReviewValues>({
    resolver: zodResolver(reviewSchema),
    defaultValues: {
      kind: 'CLIENT',
      clause: '',
      text: '',
      receivedOn: today(),
      documentId: '',
    },
  });
  const save = useMutation({
    mutationFn: async (values: ReviewValues) => {
      if (rejecting)
        await documentsApi.decide(
          version.id,
          version.version,
          'REJECTED',
          values.text,
        );
      else
        await documentsApi.review(version.id, {
          ...values,
          clause: values.clause || null,
          documentId: values.documentId || undefined,
          version: version.version,
        });
    },
    onError: refresh,
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <Modal
      title={
        rejecting ? 'Вернуть редакцию на доработку' : 'Запись согласования'
      }
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        {!rejecting && (
          <>
            <SelectField
              control={form.control}
              name="kind"
              label="Тип записи"
              options={[
                { value: 'CLIENT', label: 'Замечания клиента' },
                { value: 'LEGAL', label: 'Результат юридической проверки' },
                { value: 'SENT', label: 'Отправлено клиенту' },
              ]}
            />
            <TextField
              control={form.control}
              name="clause"
              label="Пункт договора"
              maxLength={200}
            />
            <DateField
              control={form.control}
              name="receivedOn"
              label="Дата"
              required
            />
            <SelectField
              control={form.control}
              name="documentId"
              label="Приложенный файл"
              options={(files.data ?? [])
                .filter((f) => f.contractVersionId === version.id)
                .map((f) => ({ value: f.id, label: f.fileName }))}
            />
          </>
        )}
        <TextAreaField
          control={form.control}
          name="text"
          label={rejecting ? 'Причина доработки' : 'Комментарий или заключение'}
          required
          maxLength={4000}
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить" />
      </Form>
    </Modal>
  );
}
