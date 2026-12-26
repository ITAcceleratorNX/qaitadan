import type { EmployeeResponse } from '../../shared/api/schema';
import { useReferences } from '../references/ReferencesContext';

/**
 * Где действуют обычные условия оплаты. В направлениях с оплатой AdWave их нет: там отдельные
 * «Условия оплаты AdWave».
 */
export function useTermDirections(employee: EmployeeResponse) {
  const { directions } = useReferences();
  const paysAdwave = (id: string) =>
    directions.some((item) => item.id === id && item.adwavePay);
  const ordinary = employee.directions.filter(({ id }) => !paysAdwave(id));
  return {
    ordinary,
    paysAdwave,
    hasAdwave: ordinary.length < employee.directions.length,
    /** Сотрудник только в AdWave: обычные условия ему не задают */
    adwaveOnly: employee.directions.length > 0 && ordinary.length === 0,
  };
}
