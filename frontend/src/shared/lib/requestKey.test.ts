import { renderHook } from '@testing-library/react';
import { useRequestKey } from './requestKey';

it('ключ тот же, пока тело не изменилось', () => {
  const { result, rerender } = renderHook(() => useRequestKey());
  const first = result.current({ version: 1, reason: 'Причина' });
  rerender();
  expect(result.current({ version: 1, reason: 'Причина' })).toBe(first);
  expect(result.current({ version: 2, reason: 'Причина' })).not.toBe(first);
});
