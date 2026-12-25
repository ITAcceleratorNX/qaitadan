import { formatDateTime } from '../../shared/lib/format';

export interface FactVersion {
  versionNo: number;
  reason: string;
  createdByName: string;
  createdAt: string;
}

/** Прежние значения, которые вносил человек: что было, почему и кто изменил. */
export function FactHistory<T extends FactVersion>({
  versions,
  describe,
}: {
  versions: T[];
  describe: (version: T) => string;
}) {
  if (versions.length === 0) return null;
  return (
    <details className="disclosure">
      <summary>История ({versions.length})</summary>
      <ul className="plain-list">
        {versions.map((version) => (
          <li key={version.versionNo}>
            <span>
              {describe(version)}
              <small className="muted-line">
                {version.reason} · {version.createdByName},{' '}
                {formatDateTime(version.createdAt)}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
