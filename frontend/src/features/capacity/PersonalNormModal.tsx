import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import type { EmployeeResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, SelectField } from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { specializationsQuery } from '../employees/api';
import { useReferences } from '../references/ReferencesContext';
import { normsApi } from './api';
import { MeasureFields } from './MeasureFields';
import { normBody, normSchemaFor, type NormForm } from './schema';
import { TargetFields } from './TargetFields';

/**
 * Личный норматив сотрудника (ТЗ №3 §5.2): переопределяет базовый в своей
 * специализации — для одного направления или для всех. Прежний такой же личный
 * норматив закончится накануне и останется в истории.
 */
export function PersonalNormModal({
  employee,
  values,
  onClose,
}: {
  employee: EmployeeResponse;
  /** Начальные значения формы: из строки применимого норматива или пустые */
  values: NormForm;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { workUnits } = useReferences();
  const { data: specializations } = useQuery(specializationsQuery);
  const form = useForm<NormForm>({
    resolver: zodResolver(normSchemaFor(workUnits)),
    defaultValues: values,
  });
  const { control } = form;
  const specializationId = useWatch({ control, name: 'specializationId' });
  const reference = (id: string) =>
    specializations?.find((item) => item.id === id);
  // Архивную специализацию сотрудника для нового норматива не предлагаем
  const own = employee.specializations.filter(
    ({ id }) => reference(id)?.isActive !== false,
  );
  const ownDirections = reference(specializationId)?.directionIds ?? [];
  const directions = employee.directions.filter(
    ({ id }) => !ownDirections.length || ownDirections.includes(id),
  );
  const save = useMutation({
    mutationFn: (form: NormForm) =>
      normsApi.create({
        ...normBody(form),
        level: null,
        employeeId: employee.id,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: normsApi.key });
      toast.success('Личный норматив сохранён');
      onClose();
    },
  });

  return (
    <Modal title="Личный норматив" onClose={onClose}>
      <p className="hint">
        {employee.fullName}. Личный норматив важнее базового: для направления —
        важнее общего личного.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={control}
          name="specializationId"
          label="Специализация"
          required
          options={[
            { value: '', label: 'Выберите специализацию' },
            ...own.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          onSelect={(id) => {
            // Специализация только своих направлений не бывает «общей»
            const limited = reference(id)?.directionIds ?? [];
            const current = form.getValues('directionId');
            if (limited.length && !limited.includes(current))
              form.setValue(
                'directionId',
                employee.directions.find((d) => limited.includes(d.id))?.id ??
                  '',
              );
          }}
        />
        <SelectField
          control={control}
          name="directionId"
          label="Направление"
          options={[
            ...(ownDirections.length
              ? []
              : [{ value: '', label: 'Общий для всех направлений' }]),
            ...directions.map(({ id, name }) => ({ value: id, label: name })),
          ]}
        />
        <MeasureFields />
        <TargetFields />
        <p className="muted-line">
          «Проектов одновременно» — норматив загрузки. Плановое число проектов
          для распределения оклада задаётся в условиях оплаты.
        </p>
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
