import type { WorkUnitResponse } from '../../shared/api/schema';
import type { Column } from '../../shared/ui/DataTable';
import { useAuth } from '../auth/AuthContext';
import { workUnitsApi } from './api';
import { activeColumn, ReferenceTable } from './ReferenceTable';
import { WorkUnitModal } from './WorkUnitModal';

/** «Целое» или «Дробное, 2 знака». */
export function quantityLabel({ quantityPrecision }: WorkUnitResponse) {
  return quantityPrecision === 0
    ? 'Целое'
    : `Дробное, знаков после запятой: ${quantityPrecision}`;
}

const COLUMNS: Column<WorkUnitResponse>[] = [
  { key: 'code', header: 'Код', render: ({ code }) => <code>{code}</code> },
  { key: 'name', header: 'Название', render: ({ name }) => name },
  { key: 'quantity', header: 'Количество', render: quantityLabel },
  activeColumn(),
];

/** Справочники → Единицы работ (ТЗ №3 §4). */
export default function WorkUnitsTab() {
  const { can } = useAuth();
  return (
    <ReferenceTable<WorkUnitResponse>
      label="Единицы работ"
      queryKey={workUnitsApi.key}
      list={workUnitsApi.list}
      setActive={workUnitsApi.setActive}
      columns={COLUMNS}
      canWrite={can('references.write')}
      addLabel="Добавить единицу"
      accusative="единицу работ"
      renderForm={(props) => <WorkUnitModal {...props} />}
    />
  );
}
