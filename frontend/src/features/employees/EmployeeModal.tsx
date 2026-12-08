import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import type {
  AssigneeResponse,
  EmployeeResponse,
} from '../../shared/api/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  CheckboxField,
  CheckboxGroupField,
  DateField,
  FieldRow,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { useReferences } from '../references/ReferencesContext';
import { useToast } from '../../shared/ui/Toast';
import { EMPLOYEES_KEY, employeesApi, specializationsQuery } from './api';
import {
  employeeBody,
  employeeSchema,
  employeeValues,
  type EmployeeForm,
} from './schema';
import { roleNames } from '../users/roles';

export function EmployeeModal({
  employee,
  assignees,
  onClose,
}: {
  employee: EmployeeResponse | null;
  assignees: AssigneeResponse[];
  onClose: () => void;
}) {
  const { directions, directionId, options } = useReferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: specializations = [] } = useQuery(specializationsQuery);
  const form = useForm<EmployeeForm>({
    resolver: zodResolver(employeeSchema),
    defaultValues: employeeValues(employee, directionId),
  });
  const { control } = form;
  const [category, consentBasis, isProjectPerformer] = useWatch({
    control,
    name: ['category', 'consentBasis', 'isProjectPerformer'],
  });
  const save = useMutation({
    mutationFn: (values: EmployeeForm) =>
      employee
        ? employeesApi.update(employee.id, {
            ...employeeBody(values),
            version: employee.version,
          })
        : employeesApi.create(employeeBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: EMPLOYEES_KEY });
      toast.success(
        employee ? 'Изменения карточки сохранены' : 'Сотрудник добавлен',
      );
      onClose();
    },
  });

  // Прежний менеджер мог быть отключён: он остаётся в списке
  const manager = employee?.managerUser;
  const managers = [
    ...(manager && !assignees.some(({ id }) => id === manager.id)
      ? [{ value: manager.id, label: `${manager.fullName} (отключён)` }]
      : []),
    ...assignees.map(({ id, fullName, roles }) => ({
      value: id,
      label: `${fullName} · ${roleNames(roles)}`,
    })),
  ];

  return (
    <Modal
      title={employee ? 'Изменить сотрудника' : 'Новый сотрудник'}
      onClose={onClose}
    >
      <p className="hint">
        Учётная запись не создаётся. Условия оплаты — в отдельном разделе
        «Оплата».
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField control={control} name="fullName" label="ФИО" required />
        <FieldRow>
          <SelectField
            control={control}
            name="category"
            label="Категория"
            required
            options={options('employeeCategory')}
          />
          <TextField
            control={control}
            name="position"
            label="Должность"
            placeholder="Например, SMM-специалист"
          />
        </FieldRow>
        {category === 'FREELANCER' && (
          <CheckboxField
            control={control}
            name="isOrganization"
            label="Это организация, а не человек"
          />
        )}
        <CheckboxField
          control={control}
          name="isProjectPerformer"
          label="Проектный исполнитель"
        />
        <TextField
          control={control}
          name="specializations"
          label="Специализации через запятую"
          required={isProjectPerformer}
          list="specializations"
        />
        <datalist id="specializations">
          {specializations.map(({ id, name }) => (
            <option key={id} value={name} />
          ))}
        </datalist>
        <CheckboxGroupField
          control={control}
          name="directionIds"
          label="Направления"
          options={directions
            .filter(
              ({ id, isActive }) =>
                isActive || employee?.directions.some((d) => d.id === id),
            )
            .map(({ id, name }) => ({ value: id, label: name }))}
        />
        <FieldRow>
          <TextField
            control={control}
            name="email"
            label="Email"
            type="email"
          />
          <TextField control={control} name="phone" label="Телефон" />
        </FieldRow>
        <SelectField
          control={control}
          name="managerUserId"
          label="Ответственный менеджер. Если он тимлид, сотрудник входит в его команду"
          options={[{ value: '', label: 'Не назначен' }, ...managers]}
        />
        <SelectField
          control={control}
          name="consentBasis"
          label="Согласие на обработку персональных данных"
          options={[
            { value: '', label: 'Не отмечено' },
            ...options('employeeConsentBasis'),
          ]}
        />
        {consentBasis && (
          <FieldRow>
            <DateField
              control={control}
              name="consentGivenOn"
              label="Дата согласия"
              required
            />
            <TextField
              control={control}
              name="consentDocumentRef"
              label="Документ: номер или ссылка"
            />
          </FieldRow>
        )}
        <TextAreaField
          control={control}
          name="notes"
          label="Заметки: их видят только CEO и операционный директор"
          maxLength={2000}
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
