import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { api, unwrap } from '../../../shared/api/client';
import { fetchAll } from '../../../shared/api/page';
import type { PeriodFactsResponse } from '../../../shared/api/schema';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { formatDate } from '../../../shared/lib/format';
import {
  decimalOrNull,
  money,
  optional,
  orNull,
  requiredText,
} from '../../../shared/lib/schema';
import {
  CheckboxField,
  DateField,
  FieldRow,
  Form,
  FormActions,
  MoneyField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../../shared/ui/form';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useToast } from '../../../shared/ui/Toast';
import { useAuth } from '../../auth/AuthContext';
import { servicesApi } from '../../catalog/api';
import { PROJECTS_KEY, type Project } from '../api';
import { Section } from './Section';

const factsSchema = z
  .object({
    serviceId: z.string(),
    isTemporary: z.boolean(),
    projectAmount: optional(money()),
    contractFixedAmount: optional(money()),
    kpiAmount: optional(money()),
    isRefund: z.boolean(),
    terminatedOn: z.string(),
    churnReason: z.string(),
    suspendedOn: z.string(),
    suspensionPrice: optional(money()),
    clientPeriodNo: z.string().regex(/^(\d{1,4})?$/, 'Целое число, например 3'),
    reason: requiredText(500),
  })
  .refine((v) => !v.churnReason || v.terminatedOn, {
    path: ['churnReason'],
    error: 'Причина оттока указывается вместе с датой расторжения',
  });
type FactsForm = z.infer<typeof factsSchema>;

const formValues = (f?: PeriodFactsResponse): FactsForm => ({
  serviceId: f?.serviceId ?? '',
  isTemporary: f?.isTemporary ?? false,
  projectAmount: f?.projectAmount ?? '',
  contractFixedAmount: f?.contractFixedAmount ?? '',
  kpiAmount: f?.kpiAmount ?? '',
  isRefund: f?.isRefund ?? false,
  terminatedOn: f?.terminatedOn ?? '',
  churnReason: f?.churnReason ?? '',
  suspendedOn: f?.suspendedOn ?? '',
  suspensionPrice: f?.suspensionPrice ?? '',
  clientPeriodNo: f?.clientPeriodNo == null ? '' : String(f.clientPeriodNo),
  reason: '',
});

const churn = [
  { value: '', label: 'Не указана' },
  { value: 'OUR_FAULT', label: 'По нашей вине' },
  { value: 'NOT_OUR_FAULT', label: 'Не по нашей вине' },
];

/**
 * Данные периода AdWave (ТЗ 2.1 §5): услуга, суммы договора, KPI отдельно, возврат,
 * расторжение и приостановка. Исходный срок периода не меняется.
 */
export function PeriodFactsSection({ project }: { project: Project }) {
  const { can } = useAuth();
  const period = project.latestPeriod;
  const show =
    project.rules?.adwavePay === true &&
    !!period &&
    can('project.finance.read');
  const key = ['projects', project.id, 'adwave-facts', period?.id] as const;
  const facts = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/api/v1/project-periods/{id}/adwave-facts', {
          params: { path: { id: period?.id ?? '' } },
          signal,
        }),
      ),
    enabled: show,
    ...SENSITIVE,
  });
  if (!show) return null;
  return (
    <Section
      id="project-adwave-facts"
      title={`Данные периода ${formatDate(period.startsOn)} — ${formatDate(period.endsOn)}`}
    >
      {facts.isPending ? (
        <Loading />
      ) : facts.error ? (
        <ErrorBanner error={facts.error} />
      ) : (
        <FactsForm
          key={facts.data.version}
          facts={facts.data}
          project={project}
          period={period}
          editable={facts.data.editable}
        />
      )}
    </Section>
  );
}

function FactsForm({
  facts,
  project,
  period,
  editable,
}: {
  facts: PeriodFactsResponse;
  project: Project;
  period: { id: string; startsOn: string; endsOn: string };
  editable: boolean;
}) {
  const toast = useToast();
  const cache = useQueryClient();
  const form = useForm<FactsForm>({
    resolver: zodResolver(factsSchema),
    defaultValues: formValues(facts),
  });
  const terminated = useWatch({ control: form.control, name: 'terminatedOn' });
  const services = useQuery({
    queryKey: [...servicesApi.key, 'direction', project.directionId],
    queryFn: ({ signal }) =>
      fetchAll((page) =>
        servicesApi.list(
          { status: 'active', directionId: project.directionId },
          page,
          signal,
        ),
      ),
  });
  const save = useMutation({
    mutationFn: (v: FactsForm) =>
      unwrap(
        api.PUT('/api/v1/project-periods/{id}/adwave-facts', {
          params: { path: { id: period.id } },
          body: {
            version: facts.version,
            serviceId: orNull(v.serviceId),
            isTemporary: v.isTemporary,
            projectAmount: decimalOrNull(v.projectAmount),
            contractFixedAmount: decimalOrNull(v.contractFixedAmount),
            kpiAmount: decimalOrNull(v.kpiAmount),
            isRefund: v.isRefund,
            terminatedOn: orNull(v.terminatedOn),
            churnReason: v.terminatedOn
              ? (orNull(v.churnReason) as 'OUR_FAULT' | 'NOT_OUR_FAULT' | null)
              : null,
            suspendedOn: orNull(v.suspendedOn),
            suspensionPrice: decimalOrNull(v.suspensionPrice),
            clientPeriodNo: v.clientPeriodNo
              ? Number.parseInt(v.clientPeriodNo, 10)
              : null,
            reason: v.reason.trim(),
          },
        }),
      ),
    onSuccess: async () => {
      // Вся карточка: вместе с формой перечитывается состояние начислений
      await cache.invalidateQueries({ queryKey: PROJECTS_KEY });
      toast.success('Данные периода сохранены');
    },
  });
  const bounds = { min: period.startsOn, max: period.endsOn };
  return (
    <Form form={form} onSubmit={save.mutateAsync}>
      <fieldset disabled={!editable} className="plain-fieldset">
        <FieldRow>
          <SelectField
            control={form.control}
            name="serviceId"
            label="Услуга"
            placeholder="Не указана"
            options={(services.data ?? []).map((s) => ({
              value: s.id,
              label: s.name,
            }))}
          />
          <CheckboxField
            control={form.control}
            name="isTemporary"
            label="Временный проект"
          />
        </FieldRow>
        <FieldRow>
          <MoneyField
            control={form.control}
            name="projectAmount"
            label="Сумма проекта"
          />
          <MoneyField
            control={form.control}
            name="contractFixedAmount"
            label="Фиксированная часть договора"
          />
        </FieldRow>
        <FieldRow>
          <MoneyField
            control={form.control}
            name="kpiAmount"
            label="Сумма KPI"
          />
          <CheckboxField
            control={form.control}
            name="isRefund"
            label="Возврат"
          />
        </FieldRow>
        <FieldRow>
          <DateField
            control={form.control}
            name="terminatedOn"
            label="Дата расторжения"
            {...bounds}
          />
          {terminated && (
            <SelectField
              control={form.control}
              name="churnReason"
              label="Причина оттока"
              options={churn}
            />
          )}
        </FieldRow>
        <FieldRow>
          <DateField
            control={form.control}
            name="suspendedOn"
            label="Приостановлен с"
            {...bounds}
          />
          <MoneyField
            control={form.control}
            name="suspensionPrice"
            label="Цена на время приостановки"
          />
        </FieldRow>
        <TextField
          control={form.control}
          name="clientPeriodNo"
          label="Номер периода клиента"
          inputMode="numeric"
          placeholder="По цепочке периодов клиента"
        />
        {editable && (
          <>
            <TextAreaField
              control={form.control}
              name="reason"
              label="Основание изменения"
              required
              maxLength={500}
            />
            <FormActions
              onCancel={() => {
                form.reset();
              }}
              submitLabel="Сохранить"
            />
          </>
        )}
      </fieldset>
      {!editable && (
        <p className="hint">
          Менять данные периода может ответственный за проект из его команды.
        </p>
      )}
    </Form>
  );
}
