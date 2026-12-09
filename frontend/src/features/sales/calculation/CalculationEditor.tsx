import { zodResolver } from '@hookform/resolvers/zod';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type {
  CalculationContextResponse,
  CalculationFieldsDto,
  CalculationResponse,
} from '../../../shared/api/schema';
import { errorMessage } from '../../../shared/api/errors';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { Button } from '../../../shared/ui/Button';
import { CheckboxGroupField } from '../../../shared/ui/CheckboxGroupField';
import { Modal } from '../../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { DecimalField, Form, FormActions } from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { packagesApi, servicesApi } from '../../catalog/api';
import { DEALS_KEY } from '../api';
import { calculationsApi, calculationsKey } from './api';
import { CalculationResult } from './CalculationResult';
import { ResourceRows } from './ResourceRows';
import {
  calculationBody,
  calculationSchema,
  calculationValues,
  type CalculationForm,
} from './schema';

const CATALOG_PAGE = { page: 1, limit: 100 };

/**
 * Черновик версии расчёта. Каждое изменение пересчитывает сервер; фиксация доступна только
 * для полного расчёта. base — черновик для правки или прежняя версия как основа новой.
 */
export function CalculationEditor({
  dealId,
  directionId,
  context,
  base,
  onClose,
}: {
  dealId: string;
  directionId: string | null;
  context: CalculationContextResponse;
  base?: CalculationResponse;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<CalculationForm>({
    resolver: zodResolver(calculationSchema),
    defaultValues: calculationValues(base),
  });
  const values = useWatch({ control: form.control }) as CalculationForm;
  const parsed = calculationSchema.safeParse(values);
  const body = useDebouncedValue(
    parsed.success ? JSON.stringify(calculationBody(parsed.data)) : null,
    400,
  );
  const preview = useQuery({
    queryKey: [...calculationsKey(dealId), 'preview', body],
    queryFn: ({ signal }) =>
      calculationsApi.preview(
        dealId,
        JSON.parse(body ?? '{}') as CalculationFieldsDto,
        signal,
      ),
    enabled: body !== null,
    placeholderData: keepPreviousData,
  });
  const filter = {
    status: 'active' as const,
    directionId: directionId ?? undefined,
  };
  const services = useQuery({
    queryKey: [...servicesApi.key, 'calculation', directionId],
    queryFn: ({ signal }) => servicesApi.list(filter, CATALOG_PAGE, signal),
  });
  const packages = useQuery({
    queryKey: [...packagesApi.key, 'calculation', directionId],
    queryFn: ({ signal }) => packagesApi.list(filter, CATALOG_PAGE, signal),
  });
  // Черновик, созданный неудачной попыткой: повтор продолжит его, а не создаст новый
  const draft = useRef(base?.status === 'DRAFT' ? base : null);
  const save = useMutation({
    mutationFn: async ({
      fix,
      values: v,
    }: {
      fix: boolean;
      values: CalculationForm;
    }) => {
      const payload = calculationBody(v);
      const saved = draft.current
        ? await calculationsApi.replace(
            draft.current.id,
            draft.current.version,
            payload,
          )
        : await calculationsApi.create(dealId, payload);
      draft.current = saved;
      return fix ? calculationsApi.fix(saved.id, saved.version) : saved;
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({
        queryKey: calculationsKey(dealId),
      });
      await queryClient.invalidateQueries({ queryKey: DEALS_KEY });
      toast.success(
        saved.status === 'FIXED'
          ? `Расчёт №${String(saved.number)} зафиксирован`
          : `Черновик расчёта №${String(saved.number)} сохранён`,
      );
      onClose();
    },
  });
  const submit = (fix: boolean) => (v: CalculationForm) =>
    save.mutateAsync({ fix, values: v });
  const complete = preview.data?.complete === true && !preview.isFetching;
  return (
    <Modal title="Расчёт проекта" onClose={onClose}>
      {!context.profileAvailable && (
        <div className="error-banner" role="alert">
          Нет действующего финансового профиля — расчёт выполнить нельзя.
          Обратитесь к CEO.
        </div>
      )}
      <Form form={form} onSubmit={submit(false)}>
        <DecimalField
          control={form.control}
          name="price"
          label="Цена проекта для клиента, ₸"
          required
        />
        <ErrorBanner error={services.error ?? packages.error} />
        <CheckboxGroupField
          control={form.control}
          name="serviceIds"
          label="Услуги"
          options={(services.data?.items ?? []).map((s) => ({
            value: s.id,
            label: s.name,
          }))}
        />
        {!base && (
          <CheckboxGroupField
            control={form.control}
            name="packageIds"
            label="Пакеты — раскроются в услуги при сохранении"
            options={(packages.data?.items ?? []).map((p) => ({
              value: p.id,
              label: p.name,
            }))}
          />
        )}
        <ResourceRows form={form} roles={context.roles} />
        <h3>Результат</h3>
        {preview.isFetching && <Loading text="Пересчёт…" />}
        <ErrorBanner error={preview.error} />
        {preview.data && <CalculationResult result={preview.data} />}
        <FormActions onCancel={onClose} submitLabel="Сохранить черновик" />
        <div className="modal-actions">
          <Button
            disabled={!complete || save.isPending}
            title={complete ? undefined : 'Неполный расчёт не фиксируется'}
            onClick={() =>
              void form.handleSubmit(async (v) => {
                try {
                  await submit(true)(v);
                } catch (error) {
                  form.setError('root.server', {
                    message: errorMessage(error),
                  });
                }
              })()
            }
          >
            Сохранить и зафиксировать
          </Button>
        </div>
      </Form>
    </Modal>
  );
}
