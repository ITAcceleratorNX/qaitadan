import type { SpecializationResponse } from '../../shared/api/schema';
import type { Column } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { OrNotSet } from '../../shared/ui/Versions';
import { useAuth } from '../auth/AuthContext';
import { specializationsApi } from './api';
import { DirectionLabels } from './DirectionLabel';
import { activeColumn, ReferenceTable } from './ReferenceTable';
import { useReferences } from './ReferencesContext';
import { SpecializationModal } from './SpecializationModal';

function SpecializationDirections({ ids }: { ids: readonly string[] }) {
  const { directions } = useReferences();
  return (
    <DirectionLabels
      directions={ids.map(
        (id) =>
          directions.find((direction) => direction.id === id) ?? {
            id,
            name: 'Направление недоступно',
          },
      )}
    />
  );
}

const COLUMNS: Column<SpecializationResponse>[] = [
  {
    key: 'code',
    header: 'Код',
    render: ({ code }) => (
      <OrNotSet value={code} format={(value) => <code>{value}</code>} />
    ),
  },
  {
    key: 'name',
    header: 'Название',
    render: ({ name, isSystem }) => (
      <>
        {name} {isSystem && <StatusBadge tone="info">Системная</StatusBadge>}
      </>
    ),
  },
  {
    key: 'directions',
    header: 'Направления',
    render: ({ directionIds }) => (
      <SpecializationDirections ids={directionIds} />
    ),
  },
  activeColumn(),
];

/**
 * Справочники → Специализации (ТЗ №3 §4). Выбранное в шапке направление
 * отбирает специализации, доступные в нём, и общие.
 */
export default function SpecializationsTab() {
  const { can } = useAuth();
  const { directionId } = useReferences();
  return (
    <ReferenceTable<SpecializationResponse>
      label="Специализации"
      queryKey={[...specializationsApi.key, directionId ?? 'all']}
      list={(filter, page, signal) =>
        specializationsApi.list({ ...filter, directionId }, page, signal)
      }
      setActive={specializationsApi.setActive}
      columns={COLUMNS}
      canWrite={can('references.write')}
      canArchive={({ isSystem }) => !isSystem}
      addLabel="Добавить специализацию"
      accusative="специализацию"
      renderForm={(props) => <SpecializationModal {...props} />}
    />
  );
}
