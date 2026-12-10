import type { ContractVersionResponse } from '../../shared/api/schema';
import { useReferences } from '../references/ReferencesContext';

export function ContractScope({
  version,
}: {
  version: ContractVersionResponse;
}) {
  const { label, workUnits } = useReferences();
  return (
    <section className="card-section">
      <h4>Структурированное приложение · редакция {version.versionNo}</h4>
      <ul className="plain-list">
        {version.items.map((i) => (
          <li key={i.id}>
            <span>
              {i.name} · {label('serviceType', i.billingType)}
            </span>
            <strong>
              {i.volume ?? i.quantity}{' '}
              {workUnits.find((u) => u.id === i.workUnitId)?.name ?? ''}
            </strong>
          </li>
        ))}
      </ul>
      <p className="hint">
        Общая цена проекта берётся из КП. Объёмы перенесены автоматически.
      </p>
    </section>
  );
}
