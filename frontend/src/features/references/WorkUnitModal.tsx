import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import type { WorkUnitResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  FieldRow,
  Form,
  FormActions,
  SelectField,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { workUnitsApi } from './api';
import { invalidateReferences } from './ReferenceTable';
import {
  workUnitBody,
  workUnitSchema,
  workUnitValues,
  type WorkUnitForm,
} from './schema';

const QUANTITY_TYPES = [
  { value: 'INTEGER', label: 'Целое количество' },
  { value: 'DECIMAL', label: 'Дробное количество' },
];

const PRECISIONS = [
  { value: '1', label: '1 знак после запятой' },
  { value: '2', label: '2 знака после запятой' },
  { value: '3', label: '3 знака после запятой' },
];

/** Создание и правка единицы работ. Код потом не меняется. */
export function WorkUnitModal({
  item,
  onClose,
}: {
  item: WorkUnitResponse | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<WorkUnitForm>({
    resolver: zodResolver(workUnitSchema),
    defaultValues: workUnitValues(item),
  });
  const { control } = form;
  const quantityType = useWatch({ control, name: 'quantityType' });
  const save = useMutation({
    mutationFn: (values: WorkUnitForm) => {
      const { code, ...fields } = workUnitBody(values);
      return item
        ? workUnitsApi.update(item.id, fields)
        : workUnitsApi.create({ code, ...fields });
    },
    onSuccess: async () => {
      await invalidateReferences(queryClient);
      toast.success(
        item ? 'Единица работ сохранена' : 'Единица работ добавлена',
      );
      onClose();
    },
  });

  return (
    <Modal
      title={item ? 'Изменить единицу работ' : 'Новая единица работ'}
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        <FieldRow>
          <TextField
            control={control}
            name="code"
            label="Код"
            required
            disabled={item !== null}
            autoComplete="off"
          />
          <TextField control={control} name="name" label="Название" required />
        </FieldRow>
        <FieldRow>
          <SelectField
            control={control}
            name="quantityType"
            label="Тип количества"
            required
            options={QUANTITY_TYPES}
          />
          {quantityType === 'DECIMAL' && (
            <SelectField
              control={control}
              name="quantityPrecision"
              label="Точность"
              required
              options={PRECISIONS}
            />
          )}
        </FieldRow>
        <TextField
          control={control}
          name="sortOrder"
          label="Порядок в списках"
          inputMode="numeric"
          placeholder="В конце списка"
        />
        {item && (
          <p className="muted-line">
            Точность влияет на новые объёмы и количества. Уже сохранённые
            значения не пересчитываются.
          </p>
        )}
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
