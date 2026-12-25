import { useRef } from 'react';
import { ApiError } from '../api/errors';

/**
 * Ключ повтора для запросов с idempotencyKey: тот же, пока отправляют то же самое, — ответ
 * потерялся, вторая запись не появится. Изменили данные — это уже новый запрос.
 */
export function useRequestKey() {
  return useAttemptKey().keyOf;
}

/**
 * То же для кнопки, которую нажимают снова с теми же данными («Обновить», «Рассчитать»): после
 * ответа `settle` забывает ключ. Обрыв связи и сбой сервера его сохраняют: запрос мог выполниться.
 */
export function useAttemptKey() {
  const last = useRef<{ body: string; key: string }>(undefined);
  return {
    keyOf: (body: object) => {
      const text = JSON.stringify(body);
      if (last.current?.body !== text)
        last.current = { body: text, key: crypto.randomUUID() };
      return last.current.key;
    },
    settle: (error: unknown) => {
      if (!error || (error instanceof ApiError && error.status < 500))
        last.current = undefined;
    },
  };
}
