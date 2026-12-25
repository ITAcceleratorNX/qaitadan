import type { LineState, RegistryFilter } from './api';
import { useProductionMonth } from './useProductionMonth';

/** Пункт того же списка статусов: утверждённая сумма разошлась с новым расчётом. */
export const DIVERGES = 'DIVERGES';
const FILTERS = { project: '', person: '', state: '' };

/**
 * Месяц, направление, версия и фильтры живут в адресе: после исправления источника и нового
 * расчёта человек возвращается к тому же отбору (ТЗ 3.2 §7).
 */
export function useRegistryParams() {
  const { get, update, directions, direction, month } = useProductionMonth();
  const [project, person, state] = [
    get('project'),
    get('person'),
    get('state'),
  ];
  const filter: RegistryFilter = {
    ...(project && { projectId: project }),
    ...(person && { employeeId: person }),
    ...(state === DIVERGES
      ? { diverges: true as const }
      : state && { state: state as LineState }),
  };
  return {
    directions,
    direction,
    month,
    versionId: get('version'),
    project,
    person,
    state,
    filter,
    isFiltered: Boolean(project || person || state),
    /** Другой месяц или направление — другой расчёт: номер версии к нему не относится. */
    setMonth: (value: string) => {
      update({ month: value, version: '' });
    },
    setDirection: (value: string) => {
      update({ direction: value, version: '', ...FILTERS });
    },
    setVersion: (value: string) => {
      update({ version: value });
    },
    set: (values: Partial<typeof FILTERS>) => {
      update(values);
    },
    reset: () => {
      update(FILTERS);
    },
  };
}
export type RegistryParams = ReturnType<typeof useRegistryParams>;
