import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { ContractResponse } from '../../shared/api/schema';
import { requiredText } from '../../shared/lib/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, TextField } from '../../shared/ui/form';
import { documentsApi } from './api';
import { useRefreshDocuments } from './useRefreshDocuments';
const schema = z.object({ number: requiredText(100) });
export function ContractNumberModal({
  contract,
  onClose,
}: {
  contract: ContractResponse;
  onClose: () => void;
}) {
  const refresh = useRefreshDocuments();
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { number: contract.number },
  });
  const save = useMutation({
    mutationFn: (v: z.infer<typeof schema>) =>
      documentsApi.number(contract.id, contract.version, v.number),
    onError: refresh,
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <Modal title="Регистрационный номер" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={form.control}
          name="number"
          label="Номер договора"
          maxLength={100}
          required
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить номер" />
      </Form>
    </Modal>
  );
}
