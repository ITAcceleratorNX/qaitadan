import { useProductionMonth } from '../production-payroll/useProductionMonth';
import type { Section, StatementFilter } from './api';

/** Пункт того же списка: строки, которые не дают утвердить ведомость. */
export const ISSUES = 'ISSUES';
const FILTERS = { project: '', person: '', show: '' };

/**
 * Месяц, направление, версия и фильтры живут в адресе: после исправления источника человек
 * возвращается к тому же отбору (ТЗ 3.3 §5).
 */
export function useStatementParams() {
  const { get, update, directions, direction, month } = useProductionMonth();
  const [project, person, show] = [get('project'), get('person'), get('show')];
  const filter: StatementFilter = {
    ...(project && { projectId: project }),
    ...(person && { employeeId: person }),
    ...(show === ISSUES
      ? { issues: true as const }
      : show && { section: show as Section }),
  };
  const revision = get('revision');
  return {
    directions,
    direction,
    month,
    /** null — действующая версия */
    revision: /^[1-9]\d{0,5}$/.test(revision) ? parseInt(revision, 10) : null,
    project,
    person,
    show,
    filter,
    isFiltered: Boolean(project || person || show),
    /** Другой месяц — другая ведомость: номер версии к нему не относится. */
    setMonth: (value: string) => {
      update({ month: value, revision: '' });
    },
    setDirection: (value: string) => {
      update({ direction: value, revision: '', ...FILTERS });
    },
    setRevision: (value: string) => {
      update({ revision: value });
    },
    set: (values: Partial<typeof FILTERS>) => {
      update(values);
    },
    reset: () => {
      update(FILTERS);
    },
  };
}
export type StatementParams = ReturnType<typeof useStatementParams>;
