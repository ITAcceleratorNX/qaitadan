import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { DirectionResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import { FieldRow, Form, FormActions, TextField } from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { directionsApi } from './api';
import { invalidateReferences } from './ReferenceTable';
import {
  directionBody,
  directionSchema,
  directionValues,
  type DirectionForm,
} from './schema';

/**
 * Правка направления: название, цвет метки и порядок. Код не меняется, а новые
 * направления здесь не создаются — Qaitadan и Adwave уже есть (ТЗ №3 §4).
 */
export function DirectionModal({
  item,
  onClose,
}: {
  item: DirectionResponse;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<DirectionForm>({
    resolver: zodResolver(directionSchema),
    defaultValues: directionValues(item),
  });
  const { control } = form;
  const save = useMutation({
    mutationFn: (values: DirectionForm) =>
      directionsApi.update(item.id, directionBody(values)),
    onSuccess: async () => {
      await invalidateReferences(queryClient);
      toast.success('Направление сохранено');
      onClose();
    },
  });

  return (
    <Modal title={`Направление ${item.code}`} onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField control={control} name="name" label="Название" required />
        <FieldRow>
          <TextField
            control={control}
            name="color"
            label="Цвет метки"
            type="color"
            required
          />
          <TextField
            control={control}
            name="sortOrder"
            label="Порядок в списках"
            inputMode="numeric"
          />
        </FieldRow>
        <p className="muted-line">
          Направление записи не выдаёт прав доступа: их задают роли в
          «Настройках».
        </p>
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
