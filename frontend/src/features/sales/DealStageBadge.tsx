import { DirectionTag, StatusBadge } from '../../shared/ui/Feedback';
import { useReferences, type EnumName } from '../references/ReferencesContext';
import { type DealStage } from './stages';

/** Этап сделки с номером из процесса; отказ показывается вместо этапа. */
export function DealStageBadge({
  stage,
  lost,
  label,
}: {
  stage: DealStage;
  lost: boolean;
  label: (name: EnumName, code: string) => string;
}) {
  if (lost) return <StatusBadge tone="danger">Отказ</StatusBadge>;
  return (
    <StatusBadge tone={stage === 'CONTRACT_SIGNED' ? 'success' : 'info'}>
      {label('dealStage', stage)}
    </StatusBadge>
  );
}

/** Направление сделки; до расчёта (1.4) его может не быть. */
export function DealDirection({ directionId }: { directionId: string | null }) {
  const { directions } = useReferences();
  const direction = directions.find(({ id }) => id === directionId);
  if (!direction) return <DirectionTag name="Без направления" />;
  return <DirectionTag name={direction.name} color={direction.color} />;
}
