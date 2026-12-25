import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import type { SalaryDirectionsResponse } from '../../shared/api/schema';
import { useEditedVersion } from '../../shared/lib/editedVersion';
import { requiredText } from '../../shared/lib/schema';
import { EditActions } from '../../shared/ui/EditActions';
import { Form, SelectField, TextAreaField } from '../../shared/ui/form';
import { Modal } from '../../shared/ui/Modal';
import { useToast } from '../../shared/ui/Toast';
import { formatMonth, monthOptions } from '../accruals/format';
import { salaryDirectionsApi } from './api';

const schema = z.object({
  directionId: z.string().min(1, 'Выберите направление'),
  effectiveMonth: z.string().min(1),
  reason: requiredText(1000),
});
type ChoiceForm = z.infer<typeof schema>;

/** Новая запись о месте оклада: прежние остаются в истории, утверждённые месяцы не меняются. */
export function SalaryDirectionDialog({
  data,
  onClose,
}: {
  data: SalaryDirectionsResponse;
  onClose: () => void;
}) {
  const toast = useToast();
  const client = useQueryClient();
  const last = data.versions[0];
  const edit = useEditedVersion({ version: last?.versionNo, last });
  const form = useForm<ChoiceForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      directionId: data.currentDirectionId ?? '',
      effectiveMonth: data.month,
      reason: '',
    },
  });
  const chosenId = useWatch({ control: form.control, name: 'directionId' });
  const chosen = data.directions.find(({ id }) => id === chosenId);
  const save = useMutation({
    mutationFn: ({ reason, ...choice }: ChoiceForm) =>
      salaryDirectionsApi.choose(data.employeeId, {
        ...choice,
        reason: reason.trim(),
        expectedVersion: edit.base.version ?? null,
      }),
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: salaryDirectionsApi.key(data.employeeId),
      });
      toast.success('Направление оклада сохранено');
      onClose();
    },
    // Запись мог сделать другой человек: показать его выбор до повтора
    onError: () =>
      client.invalidateQueries({
        queryKey: salaryDirectionsApi.key(data.employeeId),
      }),
  });
  return (
    <Modal title="Кто выплачивает оклад" onClose={onClose}>
      <p className="hint">
        Оклад начисляется один раз. Его учтёт ведомость выбранного направления,
        остальные покажут как учтённый отдельно.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="directionId"
          label="Направление"
          required
          placeholder="Выберите направление"
          options={data.directions.map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
        />
        {chosen?.adwavePay && (
          <p className="hint is-warning">
            Ведомость {chosen.name} пока учитывает только оклад по шкале
            проектов. Обычный оклад в неё не попадёт: проверьте, что его там
            выплатят.
          </p>
        )}
        <SelectField
          control={form.control}
          name="effectiveMonth"
          label="Начиная с месяца"
          required
          options={monthOptions(data.month, 12)}
        />
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание"
          required
          maxLength={1000}
        />
        <EditActions
          edit={edit}
          save={save}
          changes={() =>
            last
              ? [
                  `Последний выбор: ${last.directionName}, с ${formatMonth(last.effectiveMonth)} (${last.createdByName})`,
                ]
              : []
          }
          onCancel={onClose}
        />
      </Form>
    </Modal>
  );
}
