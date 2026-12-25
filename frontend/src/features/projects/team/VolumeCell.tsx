import { formatQuantity } from '../../../shared/lib/format';
import { useReferences } from '../../references/ReferencesContext';
import type { VolumeRow } from '../volumes';

/** «12 из 20 Рилс · доля 60 %» и исполнение; разные единицы — отдельными строками. */
export function VolumeCell({ volumes }: { volumes: VolumeRow[] }) {
  const { workUnits } = useReferences();
  const planned = volumes.filter(
    ({ allocated, accepted }) => allocated !== null || accepted !== '0',
  );
  if (planned.length === 0)
    return <span className="muted-line">Не распределён</span>;
  return planned.map((row) => {
    const unit = workUnits.find(({ id }) => id === row.workUnitId)?.name;
    return (
      <div key={row.scopeItemId}>
        {row.itemName}: {formatQuantity(row.allocated ?? '0')}
        {row.contractPlan && ` из ${formatQuantity(row.contractPlan)}`}
        {unit && unit !== row.itemName && ` ${unit}`}
        {row.sharePercent && ` · доля ${formatQuantity(row.sharePercent)} %`}
        <div className="muted-line">
          Принято {formatQuantity(row.accepted)}
          {row.completionPercent &&
            ` (${formatQuantity(row.completionPercent)} %)`}
          {row.reserved !== '0' && `, в работе ${formatQuantity(row.reserved)}`}
          {row.executionRemainder &&
            `, осталось ${formatQuantity(row.executionRemainder)}`}
        </div>
      </div>
    );
  });
}
