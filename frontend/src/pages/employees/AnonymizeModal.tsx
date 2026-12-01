import { useState } from 'react';
import { anonymizeEmployee, type Employee } from '../../api/employees';
import { FormActions, TextAreaField } from '../../components/fields';
import { Modal } from '../../components/Modal';
import { useSubmit } from '../../hooks/useSubmit';

type AnonymizeModalProps = {
  employee: Employee;
  onClose: () => void;
  onSaved: () => void;
};

export function AnonymizeModal({
  employee,
  onClose,
  onSaved,
}: AnonymizeModalProps) {
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  const { error, saving, onSubmit } = useSubmit(async () => {
    await anonymizeEmployee(employee.id, reason);
    onSaved();
  });

  return (
    <Modal title={`Обезличить: ${employee.fullName}`} onClose={onClose}>
      <p className="hint">
        Делайте это только по запросу самого человека. ФИО, контакты, заметки,
        ссылка на согласие и связь с учётной записью будут стёрты в карточке и в
        журнале. Условия оплаты и начисления останутся. Сама учётная запись,
        если она была, не изменится.
      </p>
      <form onSubmit={onSubmit}>
        <TextAreaField
          label="Основание, например «Заявление от 01.12.2026, № 4». Без персональных данных: эта запись останется"
          required
          maxLength={500}
          value={reason}
          onChange={setReason}
        />
        <label className="check-line">
          <input
            type="checkbox"
            required
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Понимаю, что данные нельзя будет восстановить
        </label>
        <FormActions
          error={error}
          saving={saving}
          onCancel={onClose}
          submitLabel="Обезличить"
          danger
        />
      </form>
    </Modal>
  );
}
