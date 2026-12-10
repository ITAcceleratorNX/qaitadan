import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { specializationsQuery } from '../employees/api';

/** Название специализации норматива; без права на список — пусто. */
export function useSpecializationName() {
  const { can } = useAuth();
  const { data } = useQuery({
    ...specializationsQuery,
    enabled: can('employees.read'),
  });
  return (id: string | null) =>
    (id && data?.find((s) => s.id === id)?.name) ?? '';
}
