import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { errorMessage } from '../../../shared/api/errors';
import { today } from '../../../shared/lib/format';
import {
  CheckboxField,
  FieldRow,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../../shared/ui/form';
import { Modal } from '../../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../../shared/ui/QueryState';
import type { SelectOption } from '../../../shared/ui/Select';
import { useToast } from '../../../shared/ui/Toast';
import { monthOf } from '../../accruals/format';
import { useReferences } from '../../references/ReferencesContext';
import { payrollRulesApi, type RulesVersion } from './api';
import {
  CHOICE_RULES,
  initialMonth,
  rulesSchema,
  startMonths,
  type RulesForm,
} from './model';
import { effectiveRulesQuery } from './queries';

/** Черновик правил: новый — от правил месяца начала, существующий — правка. */
export function RulesDialog({
  directionId,
  draft,
  month,
  earliestMonth,
  onClose,
}: {
  directionId: string;
  draft: RulesVersion | null;
  /** Месяц, открытый на экране: с него предлагается начать новую версию */
  month: string;
  earliestMonth: string | null;
  onClose: () => void;
}) {
  const months = startMonths(monthOf(today()), earliestMonth);
  const start = initialMonth(months, draft?.effectiveMonth ?? month);
  const base = useQuery({
    ...effectiveRulesQuery(directionId, start),
    enabled: !draft,
  });
  const rules = draft?.rules ?? base.data?.rules;
  return (
    <Modal
      title={draft ? 'Черновик правил зарплаты' : 'Новая версия правил'}
      onClose={onClose}
    >
      <p className="hint">
        Черновик не действует, пока его не опубликуют. Подтверждённые и закрытые
        месяцы выбрать нельзя: их правила не меняются.
      </p>
      {rules ? (
        <RulesDraftForm
          directionId={directionId}
          draft={draft}
          months={months}
          initial={{
            effectiveMonth: start,
            rules,
            reason: draft?.reason ?? '',
          }}
          onClose={onClose}
        />
      ) : base.error ? (
        <ProtectedError error={base.error} />
      ) : (
        <Loading />
      )}
    </Modal>
  );
}

function RulesDraftForm({
  directionId,
  draft,
  months,
  initial,
  onClose,
}: {
  directionId: string;
  draft: RulesVersion | null;
  months: SelectOption[];
  initial: RulesForm;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { options } = useReferences();
  // Один ключ на открытие формы: повторная отправка не создаст второй черновик
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const form = useForm<RulesForm>({
    resolver: zodResolver(rulesSchema),
    defaultValues: initial,
  });
  const { control, formState } = form;
  const rulesEdited = formState.dirtyFields.rules !== undefined;
  const save = useMutation({
    mutationFn: (values: RulesForm) =>
      draft
        ? payrollRulesApi.update(draft.id, {
            ...values,
            version: draft.version,
          })
        : payrollRulesApi.create({ ...values, directionId, idempotencyKey }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: payrollRulesApi.key });
      toast.success(draft ? 'Черновик сохранён' : 'Черновик создан');
      onClose();
    },
  });

  /**
   * Новая версия продолжает правила своего месяца: иначе она молча отменила бы то, что
   * опубликовано с него. Правки пользователя не трогаем.
   */
  const continueFrom = async (month: string) => {
    if (draft || rulesEdited) return;
    try {
      const { rules } = await queryClient.query(
        effectiveRulesQuery(directionId, month),
      );
      if (form.getValues('effectiveMonth') === month)
        form.resetField('rules', { defaultValue: rules });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <Form form={form} onSubmit={save.mutateAsync}>
      <SelectField
        control={control}
        name="effectiveMonth"
        label="Действуют с месяца"
        options={months}
        onSelect={(month) => void continueFrom(month)}
        required
      />
      <FieldRow>
        {CHOICE_RULES.map((rule) => (
          <SelectField
            key={rule.name}
            control={control}
            name={`rules.${rule.name}`}
            label={rule.label}
            options={options(rule.values)}
            required
          />
        ))}
      </FieldRow>
      <CheckboxField
        control={control}
        name="rules.statementSelfApproval"
        label="Можно утвердить ведомость, в которой есть своя строка"
      />
      <TextAreaField
        control={control}
        name="reason"
        label="Основание изменения"
        required
        maxLength={1000}
      />
      <FormActions onCancel={onClose} />
    </Form>
  );
}
