import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import type {
  EmployeeResponse,
  RoleRateCardResponse,
} from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  DateField,
  FieldRow,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { useAuth } from '../auth/AuthContext';
import { specializationsQuery } from '../employees/api';
import { useReferences } from '../references/ReferencesContext';
import { allTermsQuery, paymentTermsApi, rateTemplatesQuery } from './api';
import {
  TERM_FIELDS,
  termBody,
  termSchemaFor,
  termValues,
  type TermForm,
} from './schema';
import { templateValues } from './template';
import { TermFields } from './TermFields';
import { useTermDirections } from './useTermDirections';
import { useTermSaved } from './useTermSaved';
import { SENSITIVE } from '../../shared/api/sensitive';
import { compare } from '../../shared/lib/decimal';
import { formatMoney } from '../../shared/lib/format';

/**
 * Подпись базовой ставки: роль в проекте, область, схема и суммы. Без роли и сумм ставки
 * разных ролей с одной схемой выглядели одинаково.
 */
function templateLabel(card: RoleRateCardResponse, scheme: string) {
  const amounts = [
    card.baseSalary && `оклад ${formatMoney(card.baseSalary)}`,
    card.ratePerProject &&
      compare(card.ratePerProject, '0') > 0 &&
      `${formatMoney(card.ratePerProject)} за проект`,
  ].filter(Boolean);
  return [
    card.projectRole?.name,
    card.specialization?.name ??
      (card.projectRole ? null : 'Без специализации'),
    card.direction?.name,
    scheme,
    amounts.join(' + '),
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Новые условия оплаты сотрудника. Если в той же области уже есть условия,
 * прежние закончатся накануне и останутся в истории.
 */
export function TermModal({
  employee,
  onClose,
}: {
  employee: EmployeeResponse;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const onSaved = useTermSaved(employee.id);
  const { label, workUnits } = useReferences();
  const { ordinary, hasAdwave } = useTermDirections(employee);
  const names = ordinary.map(({ name }) => name).join(', ');
  const form = useForm<TermForm>({
    resolver: zodResolver(termSchemaFor(workUnits)),
    defaultValues: termValues(),
  });
  const { control } = form;
  const [scheme, specializationId, baseRateCardId, validFrom] = useWatch({
    control,
    name: ['scheme', 'specializationId', 'baseRateCardId', 'validFrom'],
  });
  const { data: specializations } = useQuery(specializationsQuery);
  const templates = useQuery({
    ...SENSITIVE,
    ...rateTemplatesQuery(validFrom),
    enabled: can('base_rates.read') && Boolean(validFrom),
  });
  const reference = (id: string) =>
    specializations?.find((item) => item.id === id);
  const hasSpecialization = (id: string) =>
    employee.specializations.some((item) => item.id === id);
  /**
   * Ставка роли в проекте — только если роль подходит сотруднику: у роли со
   * специализацией она должна быть у сотрудника. Роли без специализации (тимлид,
   * опер. маркетолог, копирайтер) предлагаются сотрудникам без специализации.
   */
  const ownRole = (role: RoleRateCardResponse['projectRole']) =>
    !role ||
    (role.specializationId
      ? hasSpecialization(role.specializationId)
      : employee.specializations.length === 0);
  const own = (card: RoleRateCardResponse) =>
    (!card.specialization || hasSpecialization(card.specialization.id)) &&
    ownRole(card.projectRole) &&
    (!card.direction || ordinary.some(({ id }) => id === card.direction?.id));
  const suitable = (templates.data ?? []).filter(own);
  const template = suitable.find(({ id }) => id === baseRateCardId);

  // Область — только у переменных схем; шаблон со специализацией её фиксирует
  const specializationOptions = employee.specializations.filter(
    ({ id }) =>
      reference(id)?.isActive !== false &&
      (!template?.specialization || template.specialization.id === id),
  );
  const limited = reference(specializationId)?.directionIds ?? [];
  const directionOptions = ordinary.filter(
    ({ id }) =>
      (!limited.length || limited.includes(id)) &&
      (!template?.direction || template.direction.id === id),
  );

  /**
   * Область спрашиваем, только когда есть из чего выбирать: у таргетолога одного
   * направления ставка и так за всю работу. Но узкая ставка в расчёте важнее общей:
   * если такая уже есть, без выбора области её не заменить — поле остаётся.
   */
  const existing = useQuery({
    ...SENSITIVE,
    ...allTermsQuery(employee.id),
  });
  const askScope = (key: 'specialization' | 'direction', count: number) =>
    count > 1 ||
    existing.isError ||
    (existing.data ?? []).some((term) => term[key] !== null);
  const asked = {
    specialization: askScope('specialization', employee.specializations.length),
    direction: askScope('direction', ordinary.length),
  };

  const save = useMutation({
    mutationFn: (values: TermForm) =>
      paymentTermsApi.create(employee.id, {
        ...termBody(values, 'KZT'),
        specializationId:
          TERM_FIELDS[values.scheme].scope && asked.specialization
            ? values.specializationId || null
            : null,
        directionId:
          TERM_FIELDS[values.scheme].scope && asked.direction
            ? values.directionId || null
            : null,
        baseRateCardId: values.baseRateCardId || null,
        validFrom: values.validFrom,
      }),
    onSuccess: async (saved) => {
      await onSaved(saved, 'Условия оплаты сохранены');
      onClose();
    },
  });

  return (
    <Modal title="Новые условия оплаты" onClose={onClose}>
      {hasAdwave && (
        <p className="hint">
          Действуют только в проектах {names}. Для AdWave заполните «Условия
          оплаты AdWave».
        </p>
      )}
      <Form form={form} onSubmit={save.mutateAsync}>
        {can('base_rates.read') && (
          <>
            <SelectField
              control={control}
              name="baseRateCardId"
              label="Шаблон из базовой ставки"
              options={[
                { value: '', label: 'Без шаблона' },
                ...suitable.map((card) => ({
                  value: card.id,
                  label: templateLabel(
                    card,
                    label('paymentScheme', card.scheme),
                  ),
                })),
              ]}
              onSelect={(id) => {
                const card = suitable.find((item) => item.id === id);
                if (card)
                  form.reset({ ...form.getValues(), ...templateValues(card) });
              }}
            />
            {template && (
              <p className="hint">
                Суммы скопированы из базовой ставки и сохранятся в условиях
                сотрудника: изменение базовой ставки их не изменит.
              </p>
            )}
          </>
        )}
        <TermFields
          onSchemeChange={() => {
            // Шаблон другой схемы backend не примет
            form.setValue('baseRateCardId', '');
          }}
        />
        {TERM_FIELDS[scheme].scope ? (
          asked.specialization || asked.direction ? (
            <FieldRow>
              {asked.specialization && (
                <SelectField
                  control={control}
                  name="specializationId"
                  label="Специализация"
                  options={[
                    ...(template?.specialization
                      ? []
                      : [{ value: '', label: 'Все специализации' }]),
                    ...specializationOptions.map(({ id, name }) => ({
                      value: id,
                      label: name,
                    })),
                  ]}
                />
              )}
              {asked.direction && (
                <SelectField
                  control={control}
                  name="directionId"
                  label="Направление"
                  options={[
                    ...(template?.direction
                      ? []
                      : [
                          {
                            value: '',
                            // Одно направление — это и есть «все»
                            label:
                              ordinary.length > 1 ? 'Все направления' : names,
                          },
                        ]),
                    ...(ordinary.length > 1 || template?.direction
                      ? directionOptions
                      : []
                    ).map(({ id, name }) => ({ value: id, label: name })),
                  ]}
                />
              )}
            </FieldRow>
          ) : (
            <p className="muted-line">
              Ставка действует на всю работу сотрудника.
            </p>
          )
        ) : (
          <p className="muted-line">
            Оклад один на сотрудника: его не задают отдельно по направлениям и
            специализациям.
          </p>
        )}
        <DateField
          control={control}
          name="validFrom"
          label="Действуют с"
          required
        />
        <TextAreaField
          control={control}
          name="reason"
          label="Основание"
          required
          maxLength={1000}
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
