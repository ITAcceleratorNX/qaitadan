import { useStagePrerequisite } from './useStagePrerequisite';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Modal } from '../../shared/ui/Modal';
import {
  Form,
  CheckboxField,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { useReferences } from '../references/ReferencesContext';
import { dealsApi } from './api';
import { needsDirection, STAGE_HINTS, type DealStage } from './stages';
import { useRefreshDeals, type DealModalProps } from './useRefreshDeals';

const stageFormSchema = z
  .object({
    comment: z.string().trim().max(1800, 'Не длиннее 1800 символов'),
    directionId: z.string(),
    external: z.boolean(),
    needDirection: z.boolean(),
  })
  .superRefine((value, context) => {
    if (value.external && !value.comment) {
      context.addIssue({
        code: 'custom',
        path: ['comment'],
        message: 'Заполните поле',
      });
    }
    if (value.needDirection && !value.directionId) {
      context.addIssue({
        code: 'custom',
        path: ['directionId'],
        message: 'С этапа 1.4 направление обязательно',
      });
    }
  });
type StageFormValues = z.infer<typeof stageFormSchema>;

/** Перевод на следующий этап. Обязательные данные спрашиваются до отправки. */
export function StageModal({
  deal,
  to,
  onClose,
}: DealModalProps & { to: DealStage }) {
  const { label, ownDirections } = useReferences();
  const toast = useToast();
  const refresh = useRefreshDeals();
  const from = deal.stage as DealStage;
  const prerequisite = useStagePrerequisite(deal, to);
  const needDirection = needsDirection(to) && !deal.directionId;
  const form = useForm<StageFormValues>({
    resolver: zodResolver(stageFormSchema),
    defaultValues: {
      comment: '',
      directionId: '',
      external: false,
      needDirection,
    },
  });
  const external = useWatch({ control: form.control, name: 'external' });
  // Запись журнала, сделанная неудачной попыткой: повтор её не задвоит
  const noted = useRef(false);
  const save = useMutation({
    mutationFn: async (values: StageFormValues) => {
      if (values.external && !noted.current) {
        await dealsApi.addNote(deal.id, {
          kind: 'EXTERNAL_DATA',
          text: values.comment,
        });
        noted.current = true;
      }
      let version = deal.version ?? 0;
      if (needDirection) {
        version =
          (
            await dealsApi.update(deal.id, {
              version,
              directionId: values.directionId,
            })
          ).version ?? version;
      }
      const comment =
        !values.external && values.comment ? values.comment : undefined;
      return dealsApi.stage(deal.id, version, to, comment);
    },
    onSuccess: async () => {
      await refresh();
      toast.success(`Сделка переведена: ${label('dealStage', to)}`);
      onClose();
    },
    onError: () => refresh(),
  });

  return (
    <Modal title={`Перевести на «${label('dealStage', to)}»`} onClose={onClose}>
      <p className="hint">{STAGE_HINTS[to]}</p>
      {prerequisite && <p className="hint">{prerequisite}</p>}
      <Form form={form} onSubmit={save.mutateAsync}>
        {needDirection && (
          <SelectField
            control={form.control}
            name="directionId"
            label="Направление"
            required
            options={ownDirections.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
          />
        )}
        {from === 'INDIVIDUAL_PROPOSAL' && (
          <CheckboxField
            control={form.control}
            name="external"
            label="КП подготовлено вне CRM"
          />
        )}
        <TextAreaField
          control={form.control}
          name="comment"
          label={
            external ? 'Что отправлено клиенту во внешнем КП' : 'Комментарий'
          }
          required={external}
          maxLength={1800}
        />
        {external && (
          <p className="hint">
            Итог сохранится в журнале сделки с пометкой «Внешние данные»: это не
            расчёт CRM.
          </p>
        )}
        <FormActions
          disabled={!!prerequisite}
          onCancel={onClose}
          submitLabel="Перевести"
        />
      </Form>
    </Modal>
  );
}
