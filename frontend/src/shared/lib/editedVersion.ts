import { useState } from 'react';

/**
 * Запись, с которой начали правку, и её свежая версия. Сохраняют поверх начальной: если
 * запись успели изменить, человек сначала видит, что изменилось, и сам принимает новую.
 */
export function useEditedVersion<T extends { version?: number }>(latest: T) {
  const [base, setBase] = useState(latest);
  return {
    base,
    changed: base.version !== latest.version,
    accept: () => {
      setBase(latest);
    },
  };
}
