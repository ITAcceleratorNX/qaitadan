import { DirectionTag } from '../../shared/ui/Feedback';
import { useReferences } from './ReferencesContext';

type DirectionRef = { id: string; name: string; color?: string };

/**
 * Метки направлений записи. Цвет берётся из ответа, а если его там нет — из справочника.
 * Без направлений запись относится ко всем.
 */
export function DirectionLabels({
  directions,
}: {
  directions: readonly DirectionRef[];
}) {
  const { directions: known } = useReferences();
  if (directions.length === 0) return <DirectionTag name="Все направления" />;
  return (
    <>
      {directions.map(({ id, name, color }) => (
        <DirectionTag
          key={id}
          name={name}
          color={color ?? known.find((direction) => direction.id === id)?.color}
        />
      ))}
    </>
  );
}

/** Одно направление или «все», если его нет. */
export function DirectionLabel({
  direction,
}: {
  direction: DirectionRef | null;
}) {
  return <DirectionLabels directions={direction ? [direction] : []} />;
}
