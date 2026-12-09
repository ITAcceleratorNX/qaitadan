import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import type { RoleRateCardResponse } from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import { FieldRow, Form, FormActions, SelectField } from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { specializationsQuery } from '../employees/api';
import { selectable, useReferences } from '../references/ReferencesContext';
import { ratesApi } from './api';
import {
  rateBody,
  rateSchemaFor,
  rateValues,
  versionBody,
  versionSchemaFor,
  versionValues,
  type RateForm,
  type RateVersionForm,
} from './schema';
import { SchemeFields } from './SchemeFields';

/** Новая базовая ставка: область — специализация и, при необходимости, направление. */
export function RateModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { directionId, directions, workUnits } = useReferences();
  const specializations = useQuery(specializationsQuery);
  const form = useForm<RateForm>({
    resolver: zodResolver(rateSchemaFor(workUnits)),
    defaultValues: rateValues(directionId),
  });
  const { control } = form;
  const specializationId = useWatch({ control, name: 'specializationId' });
  const own = specializations.data?.find(
    ({ id }) => id === specializationId,
  )?.directionIds;
  const save = useMutation({
    mutationFn: (values: RateForm) => ratesApi.create(rateBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ratesApi.key });
      toast.success('Базовая ставка сохранена');
      onClose();
    },
  });

  return (
    <Modal title="Новая базовая ставка" onClose={onClose}>
      <p className="hint">
        Шаблон без привязки к сотруднику. Если ставка этой области уже есть,
        прежняя закончится накануне и останется в истории.
      </p>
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
                const scope = specializations.data?.find(
                  (item) => item.id === id,
                )?.directionIds;
                if (
                  scope?.length &&
                  !scope.includes(form.getValues('directionId'))
                )
                  form.setValue('directionId', scope[0] ?? '');
              }}
            />
            <SelectField
              control={control}
              name="directionId"
              label="Направление"
              options={
                own?.length
                  ? selectable(
                      directions.filter(({ id }) => own.includes(id)),
                      undefined,
                      '',
                    ).slice(1)
                  : selectable(directions, undefined, 'Все направления')
              }
            />
          </FieldRow>
          <SchemeFields />
          <FormActions onCancel={onClose} />
        </Form>
      )}
    </Modal>
  );
}

/** Новая версия ставки: область та же, остальное — с новой даты и с основанием. */
export function RateVersionModal({
  card,
  onClose,
}: {
  card: RoleRateCardResponse;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { workUnits } = useReferences();
  const form = useForm<RateVersionForm>({
    resolver: zodResolver(versionSchemaFor(card, workUnits)),
    defaultValues: versionValues(card),
  });
  const save = useMutation({
    mutationFn: (values: RateVersionForm) =>
      ratesApi.newVersion(card.id, versionBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ratesApi.key });
      toast.success('Новая версия ставки сохранена');
      onClose();
    },
  });

  return (
    <Modal title="Новая версия ставки" onClose={onClose}>
      <p className="hint">
        {card.specialization?.name ?? card.projectRole?.name} ·{' '}
        {card.direction?.name ?? 'Все направления'}. Текущая версия закончится
        накануне новой даты; уже сохранённые индивидуальные условия не
        изменятся.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SchemeFields savedWorkUnitId={card.workUnit?.id} />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
