import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type {
  ContractResponse,
  ContractVersionResponse,
} from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import {
  Form,
  FormActions,
  DateField,
  SelectField,
  CheckboxField,
} from '../../shared/ui/form';
import { DOCUMENTS_KEY, documentsApi } from './api';
import { signSchema, type SignValues } from './schema';
import { useRefreshDocuments } from './useRefreshDocuments';
export function ContractSignModal({
  contract,
  version,
  onClose,
}: {
  contract: ContractResponse;
  version: ContractVersionResponse;
  onClose: () => void;
}) {
  const refresh = useRefreshDocuments();
  const dealId = contract.dealId ?? '';
  const files = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'files', dealId],
    queryFn: ({ signal }) => documentsApi.files(dealId, signal),
  });
  const signed =
    files.data?.filter(
      (f) => f.type === 'SIGNED' && f.contractVersionId === version.id,
    ) ?? [];
  const form = useForm<SignValues>({
    resolver: zodResolver(signSchema),
    defaultValues: { signedOn: today(), documentId: '', confirmed: false },
  });
  const sign = useMutation({
    mutationFn: (values: SignValues) =>
      documentsApi.sign(
        contract.id,
        contract.version,
        values.signedOn,
        values.documentId,
      ),
    onError: refresh,
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <Modal title="Подтвердить подписание обеими сторонами" onClose={onClose}>
      <p className="hint">
        Загрузите подписанный PDF-комплект договора с приложением. После
        подтверждения файл и редакция блокируются; запуск проекта выполняется
        отдельно и допускает повтор при ошибке.
      </p>
      <Form form={form} onSubmit={sign.mutateAsync}>
        <DateField
          control={form.control}
          name="signedOn"
          label="Дата подписания"
          max={today()}
          required
        />
        <SelectField
          control={form.control}
          name="documentId"
          label="Подписанный комплект"
          required
          options={signed.map((f) => ({ value: f.id, label: f.fileName }))}
        />
        <CheckboxField
          control={form.control}
          name="confirmed"
          label="Проверил подписание договора и приложения обеими сторонами"
        />
        {signed.length === 0 && (
          <p className="hint">
            {files.isError
              ? 'Не удалось проверить файлы.'
              : files.isPending
                ? 'Проверяем файлы…'
                : 'Прикрепите подписанный PDF к выбранной редакции.'}
          </p>
        )}
        <FormActions
          disabled={files.isError || signed.length === 0}
          onCancel={onClose}
          submitLabel="Подтвердить подписание"
        />
      </Form>
    </Modal>
  );
}
