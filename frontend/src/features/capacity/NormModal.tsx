import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { Modal } from '../../shared/ui/Modal';
import {
  FieldRow,
  Form,
  FormActions,
  SelectField,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { specializationsQuery } from '../employees/api';
import { selectable, useReferences } from '../references/ReferencesContext';
import { normsApi } from './api';
import { normBody, normSchemaFor, normValues, type NormForm } from './schema';
import { TargetFields } from './TargetFields';

/**
 * Новый общий норматив. Если такой же норматив (специализация, уровень,
 * направление, контекст, показатель, единица, период) уже есть, backend
 * закроет прежний накануне — это новая версия.
 */
export function NormModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { directionId, directions, workUnits, options } = useReferences();
  const specializations = useQuery(specializationsQuery);
  const form = useForm<NormForm>({
    resolver: zodResolver(normSchemaFor(workUnits)),
    defaultValues: normValues(directionId),
  });
  const { control } = form;
  const [metric, specializationId] = useWatch({
    control,
    name: ['metric', 'specializationId'],
  });
  const chosen = specializations.data?.find(
    ({ id }) => id === specializationId,
  );
  // Специализация с направлениями — только в них или «Общий» нельзя
  const fitting = directions.filter(
    ({ id }) =>
      !chosen?.directionIds.length || chosen.directionIds.includes(id),
  );
  const save = useMutation({
    mutationFn: (values: NormForm) => normsApi.create(normBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: normsApi.key });
      toast.success('Норматив сохранён');
      onClose();
    },
  });

  return (
    <Modal title="Новый норматив" onClose={onClose}>
      {specializations.error ? (
        <p className="hint">
          Список специализаций недоступен: на него нужно право просмотра
          сотрудников.
        </p>
      ) : (
        <Form form={form} onSubmit={save.mutateAsync}>
          <FieldRow>
            <SelectField
              control={control}
              name="specializationId"
              label="Специализация"
              required
              options={selectable(
                specializations.data ?? [],
                undefined,
                'Выберите специализацию',
              )}
              onSelect={(id) => {
                // Специализация только своих направлений не бывает «общей»
                const own = specializations.data?.find(
                  (item) => item.id === id,
                )?.directionIds;
                const current = form.getValues('directionId');
                if (own?.length && !own.includes(current))
                  form.setValue('directionId', own[0] ?? '');
              }}
            />
            <SelectField
              control={control}
              name="level"
              label="Уровень"
              options={[
                { value: '', label: 'Любой' },
                ...options('capacityLevel'),
              ]}
            />
          </FieldRow>
          <FieldRow>
            <SelectField
              control={control}
              name="directionId"
              label="Направление"
              options={
                chosen?.directionIds.length
                  ? selectable(fitting, undefined, '').slice(1)
                  : selectable(fitting, undefined, 'Общий для всех направлений')
              }
            />
            <SelectField
              control={control}
              name="context"
              label="Контекст"
              required
              options={options('capacityContext')}
            />
          </FieldRow>
          <FieldRow>
            <SelectField
              control={control}
              name="metric"
              label="Показатель"
              required
              options={options('capacityMetric')}
            />
            {metric !== 'MAX_ACTIVE_PROJECTS' && (
              <SelectField
                control={control}
                name="workUnitId"
                label="Единица работ"
                required={metric === 'UNITS_PER_MONTH'}
                options={selectable(workUnits, undefined, 'Не указана')}
              />
            )}
          </FieldRow>
          {metric !== 'UNITS_PER_MONTH' && (
            <FieldRow>
              <TextField
                control={control}
                name="periodCount"
                label="Период, число"
                inputMode="numeric"
                placeholder="Без периода"
              />
              <SelectField
                control={control}
                name="periodUnit"
                label="Период, единица"
                options={[
                  { value: '', label: 'Без периода' },
                  ...options('capacityPeriodUnit'),
                ]}
              />
            </FieldRow>
          )}
          <TargetFields />
          <FormActions onCancel={onClose} />
        </Form>
      )}
    </Modal>
  );
}
