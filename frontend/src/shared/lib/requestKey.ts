import { useRef } from 'react';

/**
 * Ключ повтора для запросов с idempotencyKey: тот же, пока отправляют то же самое, — ответ
 * потерялся, вторая запись не появится. Изменили данные — это уже новый запрос.
 */
export function useRequestKey() {
  const last = useRef<{ body: string; key: string }>(undefined);
  return (body: object) => {
    const text = JSON.stringify(body);
    if (last.current?.body !== text)
      last.current = { body: text, key: crypto.randomUUID() };
    return last.current.key;
  };
}
