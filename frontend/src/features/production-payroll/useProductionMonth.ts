import { today } from '../../shared/lib/format';
import { monthOf } from '../accruals/format';
import { useReportParams } from '../adwave-report/useReportParams';
import { useReferences } from '../references/ReferencesContext';

/** Месяц и направление Production из адреса; без них — текущий месяц и первое доступное. */
export function useProductionMonth() {
  const { get, update } = useReportParams();
  const { ownDirections, directionId: chosen } = useReferences();
  // У AdWave свои схемы и свой экран
  const directions = ownDirections.filter((d) => !d.adwavePay);
  const direction =
    directions.find((d) => d.id === (get('direction') || chosen)) ??
    directions[0];
  const month = /^\d{4}-\d{2}-01$/.test(get('month'))
    ? get('month')
    : monthOf(today());
  return { get, update, directions, direction, month };
}
