import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { fetchAll } from '../../shared/api/page';
import type {
  PackageResponse,
  PackageSummaryResponse,
  ServiceResponse,
} from '../../shared/api/schema';
import { isDecimal, multiply, round, sum } from '../../shared/lib/decimal';
import { formatMoney } from '../../shared/lib/format';
import { toDecimal } from '../../shared/lib/schema';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { useToast } from '../../shared/ui/Toast';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import {
  DecimalField,
  FieldRow,
  Form,
  FormActions,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { useReferences } from '../references/ReferencesContext';
import { CATALOG_KEY, packagesApi, servicesApi } from './api';
import { CatalogFields } from './CatalogFields';
import { PackageItemFields } from './PackageItemFields';
import {
  emptyItem,
  packageBody,
  packageValues,
  type PackageForm as PackageFormValues,
  type PackageItemForm,
} from './schema';
import { packageSchemaFor } from './rules';

/** Все услуги, в том числе архивные: они могут остаться в составе пакета. */
const allServicesQuery = {
  queryKey: [...servicesApi.key, 'all'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll((page) => servicesApi.list({ status: 'all' }, page, signal)),
} as const;

/** Загружает состав пакета и услуги для выбора, потом показывает форму. */
export function PackageModal({
  item,
  onClose,
}: {
  item: PackageSummaryResponse | null;
  onClose: () => void;
}) {
  const id = item?.id;
  const pkg = useQuery({
    queryKey: [...packagesApi.key, 'one', id],
    queryFn: ({ signal }) => (id ? packagesApi.get(id, signal) : null),
  });
  const services = useQuery(allServicesQuery);
  const error = pkg.error ?? services.error;

  return (
    <Modal title={item ? 'Изменить пакет' : 'Новый пакет'} onClose={onClose}>
      {error ? (
        <ErrorBanner error={error} />
      ) : pkg.isSuccess && services.isSuccess ? (
        <PackageForm
          pkg={pkg.data}
          services={services.data}
          onClose={onClose}
        />
      ) : (
        <Loading />
      )}
    </Modal>
  );
}

/** Для подсказки в форме; точную сумму считает backend. */
function estimate(items: readonly PackageItemForm[]) {
  const lines = items
    .map(({ quantity, unitPrice }) => [
      toDecimal(quantity),
      toDecimal(unitPrice),
    ])
    .filter(
      ([quantity = '', price = '']) => isDecimal(quantity) && isDecimal(price),
    )
    .map(([quantity = '', price = '']) => multiply(quantity, price));
  return formatMoney(round(sum(lines.length > 0 ? lines : ['0']), 2));
}

function PackageForm({
  pkg,
  services,
  onClose,
}: {
  pkg: PackageResponse | null;
  services: ServiceResponse[];
  onClose: () => void;
}) {
  const { directionId, workUnits } = useReferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<PackageFormValues>({
    resolver: zodResolver(packageSchemaFor(workUnits)),
    defaultValues: packageValues(pkg, directionId),
  });
  const { control } = form;
  const items = useFieldArray({ control, name: 'items' });
  const watched = useWatch({ control, name: 'items' });
  const selectedDirection = useWatch({ control, name: 'directionId' });
  const compatible = services.filter(
    (service) =>
      !service.direction || service.direction.id === selectedDirection,
  );
  const incompatible = services.filter(
    (service) =>
      !compatible.includes(service) &&
      watched.some(
        (item) => item.source === 'CATALOG' && item.serviceId === service.id,
      ),
  );
  const mismatch = incompatible.length
    ? 'Замените услуги другого направления: ' +
      incompatible.map((s) => s.name).join(', ')
    : '';
  const save = useMutation({
    mutationFn: (values: PackageFormValues) => {
      if (mismatch) throw new Error(mismatch);
      return pkg
        ? packagesApi.update(pkg.id, {
            ...packageBody(values),
            version: pkg.version,
          })
        : packagesApi.create(packageBody(values));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CATALOG_KEY });
      toast.success(pkg ? 'Изменения пакета сохранены' : 'Пакет создан');
      onClose();
    },
  });

  return (
    <Form form={form} onSubmit={save.mutateAsync}>
      <p className="hint">
        Пакет и его состав сохраняются вместе. Уже созданные проекты не
        изменятся.
      </p>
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
          name="price"
          label="Цена пакета, ₸"
          placeholder="Не задано"
        />
        <div className="field">
          <span className="field-label">Сумма позиций, для справки</span>
          <output className="field-output">{estimate(watched)}</output>
        </div>
      </FieldRow>
      <CatalogFields saved={pkg} />

      <h3>Состав пакета</h3>
      {form.formState.errors.items?.root?.message && (
        <div className="field-error">
          {form.formState.errors.items.root.message}
        </div>
      )}
      {items.fields.map((field, index) => (
        <PackageItemFields
          key={field.id}
          index={index}
          services={compatible.filter(
            (service) =>
              !watched.some(
                (item, other) =>
                  other !== index &&
                  item.source === 'CATALOG' &&
                  item.serviceId === service.id,
              ),
          )}
          canRemove={items.fields.length > 1}
          onRemove={() => {
            items.remove(index);
          }}
        />
      ))}
      <div className="button-row">
        <Button
          variant="secondary"
          icon="plus"
          onClick={() => {
            items.append(emptyItem('CATALOG'));
          }}
        >
          Из каталога
        </Button>
        <Button
          variant="secondary"
          icon="plus"
          onClick={() => {
            items.append(emptyItem('MANUAL'));
          }}
        >
          Вручную
        </Button>
      </div>
      {mismatch && <p className="hint">{mismatch}</p>}
      <FormActions disabled={!!mismatch} onCancel={onClose} />
    </Form>
  );
}
