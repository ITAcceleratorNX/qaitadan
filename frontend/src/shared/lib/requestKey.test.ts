import { renderHook } from '@testing-library/react';
import { ApiError, NetworkError } from '../api/errors';
import { useAttemptKey, useRequestKey } from './requestKey';

it('ключ тот же, пока тело не изменилось', () => {
  const { result, rerender } = renderHook(() => useRequestKey());
  const first = result.current({ version: 1, reason: 'Причина' });
  rerender();
  expect(result.current({ version: 1, reason: 'Причина' })).toBe(first);
  expect(result.current({ version: 2, reason: 'Причина' })).not.toBe(first);
});

it('после ответа повтор кнопки — новый запрос, после обрыва связи — тот же', () => {
  const { result } = renderHook(() => useAttemptKey());
  const { keyOf, settle } = result.current;
  const lost = keyOf({ run: 1 });
  settle(new NetworkError());
  settle(new ApiError('INTERNAL_ERROR', 'Сбой', 500));
  expect(keyOf({ run: 1 })).toBe(lost);
  settle(null);
  const next = keyOf({ run: 1 });
  expect(next).not.toBe(lost);
  settle(new ApiError('CONCURRENT_MODIFICATION', 'Изменили', 409));
  expect(keyOf({ run: 1 })).not.toBe(next);
});
