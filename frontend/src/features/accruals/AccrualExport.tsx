import { useMutation } from '@tanstack/react-query';
import { saveBlob } from '../../shared/lib/download';
import { Button } from '../../shared/ui/Button';
import { useToast } from '../../shared/ui/Toast';
import { useAuth } from '../auth/AuthContext';
import { accrualsApi, type AccrualFilter } from './api';

/**
 * Выгрузка реестра в CSV по текущим фильтрам (ТЗ финансов §3, P1). Кнопка видна только
 * с правом на выгрузку: по умолчанию его нет ни у одной роли.
 */
export function AccrualExport({ filter }: { filter: AccrualFilter }) {
  const { can } = useAuth();
  const toast = useToast();
  const download = useMutation({
    mutationFn: () => accrualsApi.exportCsv(filter),
    onSuccess: (blob) => {
      saveBlob(
        blob,
        `accruals-${filter.accrualMonth?.slice(0, 7) ?? 'all'}.csv`,
      );
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });
  if (!can('accrual.export')) return null;
  return (
    <Button
      variant="secondary"
      loading={download.isPending}
      onClick={() => {
        download.mutate();
      }}
    >
      Выгрузить CSV
    </Button>
  );
}
