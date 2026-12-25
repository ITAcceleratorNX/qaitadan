import { useQuery } from '@tanstack/react-query';
import { MAX_PAGE_SIZE } from '../../shared/api/page';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDateTime } from '../../shared/lib/format';
import { Select } from '../../shared/ui/Select';
import { monthKey, productionPayrollApi, type Run } from './api';

/** Версии месяца: прежний результат остаётся доступен для сверки. Одну выбирать не из чего. */
export function VersionSelect({
  active,
  value,
  onChange,
}: {
  active: Run;
  value: string;
  onChange: (versionId: string) => void;
}) {
  const { directionId, month } = active;
  const versions = useQuery({
    ...SENSITIVE,
    queryKey: [...monthKey(directionId, month), 'versions', active.id],
    queryFn: ({ signal }) =>
      productionPayrollApi.versions(
        { directionId, month, page: 1, limit: MAX_PAGE_SIZE },
        signal,
      ),
    enabled: active.versionNo > 1,
  });
  if (active.versionNo === 1) return null;
  return (
    <Select
      aria-label="Версия расчёта"
      value={value === active.id ? '' : value}
      onChange={onChange}
      options={[
        { value: '', label: `Версия ${String(active.versionNo)}, текущая` },
        ...(versions.data?.items ?? [])
          .filter(({ id }) => id !== active.id)
          .map(({ id, versionNo, createdAt }) => ({
            value: id,
            label: `Версия ${String(versionNo)} от ${formatDateTime(createdAt)}`,
          })),
      ]}
    />
  );
}
