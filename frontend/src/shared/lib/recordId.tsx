import { createContext, useContext, type ReactNode } from 'react';

const RecordIdContext = createContext<string | null>(null);

/** Id записи из адреса карточки `<раздел>/<вкладка>/<id>`. Задаёт каркас приложения. */
export function RecordIdProvider({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  return (
    <RecordIdContext.Provider value={id}>{children}</RecordIdContext.Provider>
  );
}

/** Id открытой карточки. Вне карточки — ошибка разработки, а не пустое значение. */
export function useRecordId(): string {
  const id = useContext(RecordIdContext);
  if (id === null)
    throw new Error('useRecordId must be used within RecordIdProvider');
  return id;
}
