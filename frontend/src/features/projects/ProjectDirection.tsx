import { DirectionTag } from '../../shared/ui/Feedback';
import { useReferences } from '../references/ReferencesContext';

/** Метка направления проекта по справочнику. */
export function ProjectDirection({
  directionId,
}: {
  directionId?: string | null;
}) {
  const { directions } = useReferences();
  const direction = directions.find(({ id }) => id === directionId);
  return direction ? (
    <DirectionTag name={direction.name} color={direction.color} />
  ) : null;
}
