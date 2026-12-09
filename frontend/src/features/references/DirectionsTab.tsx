import type { DirectionResponse } from '../../shared/api/schema';
import type { Column } from '../../shared/ui/DataTable';
import { DirectionTag } from '../../shared/ui/Feedback';
import { useAuth } from '../auth/AuthContext';
import { directionsApi } from './api';
import { DirectionModal } from './DirectionModal';
import { activeColumn, ReferenceTable } from './ReferenceTable';

const COLUMNS: Column<DirectionResponse>[] = [
  { key: 'code', header: 'Код', render: ({ code }) => <code>{code}</code> },
  {
    key: 'name',
    header: 'Название',
    render: ({ name, color }) => <DirectionTag name={name} color={color} />,
  },
  activeColumn(),
];

/** Справочники → Направления (ТЗ №3 §4): список, правка и архив без создания. */
export default function DirectionsTab() {
  const { can } = useAuth();
  return (
    <ReferenceTable<DirectionResponse>
      label="Направления"
      queryKey={directionsApi.key}
      list={directionsApi.list}
      setActive={directionsApi.setActive}
      columns={COLUMNS}
      canWrite={can('directions.manage')}
      accusative="направление"
      renderForm={({ item, onClose }) =>
        item && <DirectionModal item={item} onClose={onClose} />
      }
    />
  );
}
