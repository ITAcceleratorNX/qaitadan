import { useEffect, useState } from 'react';
import {
  createEmployee,
  listSpecializations,
  updateEmployee,
  type Assignee,
  type Employee,
  type EmployeeCategory,
} from '../../api/employees';
import { fetchAll } from '../../api/page';
import { useAuth } from '../../auth/AuthContext';
import {
  FieldRow,
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
} from '../../components/fields';
import { Modal } from '../../components/Modal';
import { useSubmit } from '../../hooks/useSubmit';
import { useReferences } from '../../references/ReferencesContext';

type EmployeeModalProps = {
  employee: Employee | null;
  assignees: Assignee[];
  onClose: () => void;
  onSaved: () => void;
};

/** Новый сотрудник работает в направлении, которое выбрано в шапке. */
function toForm(employee: Employee | null, directionId: string | undefined) {
  const { consent } = employee ?? {};
  return {
    fullName: employee?.fullName ?? '',
    category: employee?.category ?? ('STAFF' as EmployeeCategory),
    isOrganization: employee?.isOrganization ?? false,
    specializations:
      employee?.specializations.map(({ name }) => name).join(', ') ?? '',
    directionIds:
      employee?.directions.map(({ id }) => id) ??
      (directionId ? [directionId] : []),
    position: employee?.position ?? '',
    email: employee?.email ?? '',
    phone: employee?.phone ?? '',
    notes: employee?.notes ?? '',
    managerUserId: employee?.managerUser?.id ?? '',
    consentGivenOn: consent?.givenOn ?? '',
    consentBasis: consent?.basis ?? '',
    consentDocumentRef: consent?.documentRef ?? '',
  };
}

function toBody(form: ReturnType<typeof toForm>) {
  return {
    fullName: form.fullName,
    category: form.category,
    isOrganization: form.category === 'FREELANCER' && form.isOrganization,
    specializations: form.specializations
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
    directionIds: form.directionIds,
    position: form.position || null,
    email: form.email || null,
    phone: form.phone || null,
    notes: form.notes || null,
    managerUserId: form.managerUserId || null,
    consent: form.consentBasis
      ? {
          givenOn: form.consentGivenOn,
          basis: form.consentBasis,
          documentRef: form.consentDocumentRef || null,
        }
      : null,
  };
}

export function EmployeeModal({
  employee,
  assignees,
  onClose,
  onSaved,
}: EmployeeModalProps) {
  const { roleNames } = useAuth();
  const { directions, directionId, options } = useReferences();
  const [form, setForm] = useState(() => toForm(employee, directionId));
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const change = (patch: Partial<typeof form>) =>
    setForm((current) => ({ ...current, ...patch }));

  useEffect(() => {
    void fetchAll(listSpecializations)
      .then((items) => setSuggestions(items.map(({ name }) => name)))
      .catch(() => setSuggestions([]));
  }, []);

  const { error, saving, onSubmit } = useSubmit(async () => {
    const body = toBody(form);
    if (employee) {
      await updateEmployee(employee.id, {
        ...body,
        version: employee.version,
      });
    } else {
      await createEmployee(body);
    }
    onSaved();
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
      <form onSubmit={onSubmit}>
        <TextField
          label="ФИО"
          required
          minLength={2}
          maxLength={200}
          value={form.fullName}
          onChange={(fullName) => change({ fullName })}
        />
        <FieldRow>
          <SelectField
            label="Категория"
            required
            value={form.category}
            options={options('employeeCategory')}
            onChange={(category) =>
              change({ category: category as EmployeeCategory })
            }
          />
          <TextField
            label="Должность"
            maxLength={100}
            placeholder="Например, SMM-специалист"
            value={form.position}
            onChange={(position) => change({ position })}
          />
        </FieldRow>
        {form.category === 'FREELANCER' && (
          <label className="check-line">
            <input
              type="checkbox"
              checked={form.isOrganization}
              onChange={(e) => change({ isOrganization: e.target.checked })}
            />
            Это организация, а не человек
          </label>
        )}
        <TextField
          label="Специализации через запятую"
          required
          list="specializations"
          value={form.specializations}
          onChange={(specializations) => change({ specializations })}
        />
        <datalist id="specializations">
          {suggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <fieldset className="check-group">
          <legend>Направления (если не выбраны, подходит всем)</legend>
          {directions
            .filter(
              ({ id, isActive }) =>
                isActive || employee?.directions.some((d) => d.id === id),
            )
            .map(({ id, name }) => (
              <label className="check-line" key={id}>
                <input
                  type="checkbox"
                  checked={form.directionIds.includes(id)}
                  onChange={(e) =>
                    change({
                      directionIds: e.target.checked
                        ? [...form.directionIds, id]
                        : form.directionIds.filter((other) => other !== id),
                    })
                  }
                />
                {name}
              </label>
            ))}
        </fieldset>
        <FieldRow>
          <TextField
            label="Email"
            type="email"
            maxLength={254}
            value={form.email}
            onChange={(email) => change({ email })}
          />
          <TextField
            label="Телефон"
            maxLength={50}
            value={form.phone}
            onChange={(phone) => change({ phone })}
          />
        </FieldRow>
        <SelectField
          label="Ответственный менеджер. Если он тимлид, сотрудник входит в его команду"
          value={form.managerUserId}
          options={[{ value: '', label: 'Не назначен' }, ...managers]}
          onChange={(managerUserId) => change({ managerUserId })}
        />
        <SelectField
          label="Согласие на обработку персональных данных"
          value={form.consentBasis}
          options={[
            { value: '', label: 'Не отмечено' },
            ...options('employeeConsentBasis'),
          ]}
          onChange={(consentBasis) => change({ consentBasis })}
        />
        {form.consentBasis && (
          <FieldRow>
            <TextField
              label="Дата согласия"
              type="date"
              required
              value={form.consentGivenOn}
              onChange={(consentGivenOn) => change({ consentGivenOn })}
            />
            <TextField
              label="Документ: номер или ссылка"
              maxLength={300}
              value={form.consentDocumentRef}
              onChange={(consentDocumentRef) => change({ consentDocumentRef })}
            />
          </FieldRow>
        )}
        <TextAreaField
          label="Заметки: их видят только CEO и операционный директор"
          maxLength={2000}
          value={form.notes}
          onChange={(notes) => change({ notes })}
        />
        <FormActions error={error} saving={saving} onCancel={onClose} />
      </form>
    </Modal>
  );
}
