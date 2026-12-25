import { useFormContext, useWatch } from 'react-hook-form';
import { SelectField } from '../../shared/ui/form';
import { useReferences } from '../references/ReferencesContext';

type TierBasisForm = {
  workUnitId: string;
  tierBasis: 'VOLUME' | 'ITEM_DURATION';
};

/** Ставка по длительности есть только у единицы, где при сдаче вводят секунды. */
export function TierBasisField() {
  const { control } = useFormContext<TierBasisForm>();
  const { options, workUnits } = useReferences();
  const [workUnitId, basis] = useWatch({
    control,
    name: ['workUnitId', 'tierBasis'],
  });
  const timed = workUnits.some(
    ({ id, tracksDuration }) => id === workUnitId && tracksDuration,
  );
  if (!timed && basis === 'VOLUME') return null;
  return (
    <SelectField
      control={control}
      name="tierBasis"
      label="Интервалы"
      options={options('paymentTierBasis')}
    />
  );
}
