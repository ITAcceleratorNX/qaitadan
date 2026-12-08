import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { ServiceResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import { useToast } from '../../shared/ui/Toast';
import {
  DecimalField,
  FieldRow,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { useReferences } from '../references/ReferencesContext';
import { CATALOG_KEY, servicesApi } from './api';
import { CatalogFields, VolumeFields } from './CatalogFields';
import {
  serviceBody,
  serviceSchema,
  serviceValues,
  type ServiceForm,
} from './schema';

export function ServiceModal({
  item,
  onClose,
}: {
  item: ServiceResponse | null;
  onClose: () => void;
}) {
  const { directionId, options } = useReferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<ServiceForm>({
    resolver: zodResolver(serviceSchema),
    defaultValues: serviceValues(item, directionId),
  });
  const save = useMutation({
    mutationFn: (values: ServiceForm) =>
      item
        ? servicesApi.update(item.id, {
            ...serviceBody(values),
            version: item.version,
          })
        : servicesApi.create(serviceBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CATALOG_KEY });
      toast.success(item ? 'Изменения услуги сохранены' : 'Услуга создана');
      onClose();
    },
  });
  const { control } = form;

  return (
    <Modal title={item ? 'Изменить услугу' : 'Новая услуга'} onClose={onClose}>
      <p className="hint">
        Цена справочная: уже созданные проекты и пакеты не изменятся.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField control={control} name="name" label="Название" required />
        <TextField
          control={control}
          name="priceValidFrom"
          label="Новая цена действует с"
          type="date"
        />
        <TextAreaField
          control={control}
          name="description"
          label="Описание"
          maxLength={2000}
        />
        <FieldRow>
          <DecimalField
            control={control}
            name="unitPrice"
            label="Базовая стоимость, ₸"
          />
          <TextField
            control={control}
            name="billingUnit"
            label="За что цена"
            placeholder="Например, месяц"
            required
          />
        </FieldRow>
        <SelectField
          control={control}
          name="type"
          label="Тип"
          options={options('serviceType')}
          required
        />
        <VolumeFields
          control={control}
          volume="volume"
          workUnitId="workUnitId"
          savedWorkUnitId={item?.workUnit?.id}
        />
        <TextAreaField
          control={control}
          name="workScope"
          label="Состав работ"
          maxLength={500}
        />
        <CatalogFields saved={item} />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
