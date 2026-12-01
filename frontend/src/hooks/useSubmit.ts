import { useState, type FormEvent } from 'react';
import { errorMessage } from '../api/client';

/** Отправка формы: блокирует кнопку и показывает ошибку backend рядом с ней. */
export function useSubmit(action: () => Promise<void>) {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, 'Не удалось сохранить'));
    } finally {
      setSaving(false);
    }
  }

  return { error, saving, onSubmit };
}
