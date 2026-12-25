import { formatDateTime } from '../../shared/lib/format';
import { Select } from '../../shared/ui/Select';
import type { Statement } from './api';
import { useStatementVersions } from './useStatement';

/** Прежние версии остаются для сверки. Одну выбирать не из чего. */
export function StatementVersionSelect({
  statement,
  value,
  onChange,
}: {
  statement: Statement;
  value: number | null;
  onChange: (revision: string) => void;
}) {
  const versions = useStatementVersions(statement);
  if (statement.revision === 1) return null;
  return (
    <Select
      aria-label="Версия ведомости"
      value={
        value === null || value === statement.revision ? '' : String(value)
      }
      onChange={onChange}
      options={[
        {
          value: '',
          label: `Версия ${String(statement.revision)}, текущая`,
        },
        ...(versions.data?.items ?? [])
          .filter(({ revision }) => revision !== statement.revision)
          .map(({ revision, composedAt }) => ({
            value: String(revision),
            label: `Версия ${String(revision)} от ${formatDateTime(composedAt)}`,
          })),
      ]}
    />
  );
}
