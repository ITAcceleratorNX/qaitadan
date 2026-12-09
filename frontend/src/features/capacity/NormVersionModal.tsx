import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { CapacityNormResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions } from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { useReferences } from '../references/ReferencesContext';
import { normsApi } from './api';
import { measureText, subjectText } from './format';
import {
  versionBody,
  versionSchemaFor,
  versionValues,
  type TargetForm,
} from './schema';
import { TargetFields } from './TargetFields';

/**
 * Новая версия норматива: значение и дата начала. Прежняя версия закончится
 * накануне и останется в истории; задним числом её не переписать.
 */
export function NormVersionModal({
  norm,
  onClose,
}: {
  norm: CapacityNormResponse;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { label, workUnits } = useReferences();
  const unit = workUnits.find(({ id }) => id === norm.workUnit?.id);
  const form = useForm<TargetForm>({
    resolver: zodResolver(versionSchemaFor(norm, unit)),
    defaultValues: versionValues(norm),
  });
  const save = useMutation({
    mutationFn: (values: TargetForm) =>
      normsApi.newVersion(norm.id, versionBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: normsApi.key });
      toast.success('Новая версия норматива сохранена');
      onClose();
    },
  });

  return (
    <Modal title="Новая версия норматива" onClose={onClose}>
      <p className="hint">
        {subjectText(norm)} · {measureText(norm, label)} ·{' '}
        {label('capacityContext', norm.context)}
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TargetFields />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
