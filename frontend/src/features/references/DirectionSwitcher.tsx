import { Select } from '../../shared/ui/Select';
import { useReferences } from './ReferencesContext';

/** Направления ролей пользователя (§6.2 плана). Если оно одно, выбирать нечего. */
export function DirectionSwitcher() {
  const { ownDirections, directionId, selectDirection } = useReferences();
  const [only] = ownDirections;

  if (!only) return null;
  if (ownDirections.length === 1) {
    return <span className="chip">{only.name}</span>;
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
      onChange={(id) => {
        selectDirection(id || undefined);
      }}
    />
  );
}
