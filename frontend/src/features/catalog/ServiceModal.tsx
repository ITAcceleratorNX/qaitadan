import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { specializationsQuery } from '../employees/api';
import { useReferences } from '../references/ReferencesContext';
import { CATALOG_KEY, servicesApi } from './api';
import { CatalogFields, VolumeFields } from './CatalogFields';
import { misfits, RequiredSpecializations } from './RequiredSpecializations';
import { serviceSchemaFor } from './rules';
import { serviceBody, serviceValues, type ServiceForm } from './schema';

export function ServiceModal({
  item,
  onClose,
}: {
  item: ServiceResponse | null;
  onClose: () => void;
}) {
  const { directionId, options, workUnits } = useReferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<ServiceForm>({
    resolver: zodResolver(serviceSchemaFor(workUnits)),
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
  const specializations = useQuery(specializationsQuery);

  /** Несовместимые специализации backend отклонит — подсказываем сразу. */
  async function submit(values: ServiceForm) {
    const wrong = misfits(
      specializations.data ?? [],
      values.specializationIds,
      values.directionId,
    );
    if (wrong.length) {
      form.setError('specializationIds', {
        message: `Не подходят направлению услуги: ${wrong.map(({ name }) => name).join(', ')}. Снимите их или выберите другое направление.`,
      });
      return;
    }
    await save.mutateAsync(values);
  }

  return (
    <Modal title={item ? 'Изменить услугу' : 'Новая услуга'} onClose={onClose}>
      <p className="hint">
        Цена справочная: уже созданные проекты и пакеты не изменятся. Пустая
        цена — «Не задано», ноль сохраняется только явно.
      </p>
      <Form form={form} onSubmit={submit}>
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
            label="Клиентская цена, ₸"
            placeholder="Не задано"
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
        <RequiredSpecializations saved={item?.specializationIds ?? []} />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
