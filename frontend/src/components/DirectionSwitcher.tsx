import { useReferences } from '../references/ReferencesContext';
import { Select } from './Select';

/** Направления ролей пользователя (§6.2 плана). Если оно одно, выбирать нечего. */
export function DirectionSwitcher() {
  const { ownDirections, directionId, selectDirection } = useReferences();

  if (ownDirections.length === 0) return null;
  if (ownDirections.length === 1) {
    return <span className="chip">{ownDirections[0].name}</span>;
  }
  return (
    <Select
      className="direction-switcher"
      aria-label="Направление"
      value={directionId ?? ''}
      options={[
        { value: '', label: 'Все направления' },
        ...ownDirections.map(({ id, name }) => ({ value: id, label: name })),
      ]}
      onChange={(id) => selectDirection(id || undefined)}
    />
  );
}
