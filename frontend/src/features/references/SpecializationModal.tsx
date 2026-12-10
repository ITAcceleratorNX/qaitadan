import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { SpecializationResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  CheckboxGroupField,
  FieldRow,
  Form,
  FormActions,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { specializationsApi } from './api';
import { invalidateReferences } from './ReferenceTable';
import { useReferences } from './ReferencesContext';
import {
  specializationBody,
  specializationSchema,
  specializationValues,
  type SpecializationForm,
} from './schema';

/**
 * Создание и правка специализации. Это квалификация исполнителя, а не роль CRM:
 * доступа она не даёт (ТЗ №3 §3). У системной меняются только направления.
 */
export function SpecializationModal({
  item,
  onClose,
}: {
  item: SpecializationResponse | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { directions } = useReferences();
  const form = useForm<SpecializationForm>({
    resolver: zodResolver(specializationSchema),
    defaultValues: specializationValues(item),
  });
  const { control } = form;
  const saved = item?.directionIds ?? [];
  // Выбрать можно действующие направления; уже выбранное архивное остаётся
  const options = directions
    .filter(({ id, isActive }) => isActive || saved.includes(id))
    .map(({ id, name, isActive }) => ({
      value: id,
      label: isActive ? name : `${name} (архив)`,
    }));
  const save = useMutation({
    mutationFn: (values: SpecializationForm) => {
      const { code, name, directionIds } = specializationBody(values);
      if (!item) return specializationsApi.create({ code, name, directionIds });
      return specializationsApi.update(
        item.id,
        item.isSystem ? { directionIds } : { name, directionIds },
      );
    },
    onSuccess: async () => {
      await invalidateReferences(queryClient);
      toast.success(
        item ? 'Специализация сохранена' : 'Специализация добавлена',
      );
      onClose();
    },
  });

  return (
    <Modal
      title={item ? 'Изменить специализацию' : 'Новая специализация'}
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        {item?.isSystem && (
          <p className="hint">
            Системная специализация: название и архив защищены, менять можно
            только направления.
          </p>
        )}
        <FieldRow>
          <TextField
            control={control}
            name="code"
            label="Код"
            required
            disabled={item !== null}
            autoComplete="off"
          />
          <TextField
            control={control}
            name="name"
            label="Название"
            required
            disabled={item?.isSystem}
          />
        </FieldRow>
        <CheckboxGroupField
          control={control}
          name="directionIds"
          label="Доступна в направлениях"
          options={options}
        />
        <p className="muted-line">
          Без отметок — доступна во всех направлениях. Специализация не даёт
          прав доступа в CRM: их задают роли в «Настройках».
        </p>
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
