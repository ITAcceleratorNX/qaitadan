import { useState } from 'react';
import {
  setEmployeeAccount,
  type Assignee,
  type Employee,
} from '../../api/employees';
import { useAuth } from '../../auth/AuthContext';
import { FormActions, SelectField } from '../../components/fields';
import { Modal } from '../../components/Modal';
import { useSubmit } from '../../hooks/useSubmit';

type EmployeeAccountModalProps = {
  employee: Employee;
  assignees: Assignee[];
  onClose: () => void;
  onSaved: () => void;
};

export function EmployeeAccountModal({
  employee,
  assignees,
  onClose,
  onSaved,
}: EmployeeAccountModalProps) {
  const { roleNames } = useAuth();
  const { account } = employee;
  const [userId, setUserId] = useState(account?.id ?? '');

  const { error, saving, onSubmit } = useSubmit(async () => {
    await setEmployeeAccount(employee.id, {
      userId: userId || null,
      version: employee.version,
    });
    onSaved();
  });

  return (
    <Modal title={`Учётная запись: ${employee.fullName}`} onClose={onClose}>
      <p className="hint">
        Пользователь увидит данные этого сотрудника как свои: начисления, а РОП
        — и условия оплаты. Проверьте, что это один и тот же человек. Изменение
        попадёт в журнал доступов.
      </p>
      <form onSubmit={onSubmit}>
        <SelectField
          label="Учётная запись"
          value={userId}
          options={[
            { value: '', label: 'Не связана' },
            ...(account && !assignees.some(({ id }) => id === account.id)
              ? [{ value: account.id, label: `${account.fullName} (отключён)` }]
              : []),
            ...assignees.map(({ id, fullName, email, roles }) => ({
              value: id,
              label: `${fullName} · ${roleNames(roles)} · ${email}`,
            })),
          ]}
          onChange={setUserId}
        />
        <FormActions error={error} saving={saving} onCancel={onClose} />
      </form>
    </Modal>
  );
}
