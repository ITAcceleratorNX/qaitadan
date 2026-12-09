import type {
  CapacityNormResponse,
  EmployeeResponse,
} from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import type { NormMeasure } from './api';
import { normValues, versionValues, type NormForm } from './schema';

/** Источник применимого норматива — в порядке приоритета backend (ТЗ №3 §5.2). */
export function normSource({ employee, direction }: CapacityNormResponse) {
  if (employee)
    return direction ? 'Индивидуальный по направлению' : 'Индивидуальный общий';
  return direction ? 'Базовый по направлению' : 'Общий базовый';
}

export const isPersonal = (norm: CapacityNormResponse) =>
  norm.employee !== null;

export const measureOf = (norm: CapacityNormResponse): NormMeasure => ({
  context: norm.context,
  metric: norm.metric,
  workUnitId: norm.workUnit?.id ?? null,
  periodCount: norm.periodCount,
  periodUnit: norm.periodUnit,
});

const measureKey = (measure: NormMeasure) =>
  [
    measure.context,
    measure.metric,
    measure.workUnitId ?? '',
    measure.periodCount ?? '',
    measure.periodUnit ?? '',
  ].join('|');

/** Строка применимого норматива: что спросить у backend и как подписать. */
export type ApplicableRow = {
  key: string;
  specialization: { id: string; name: string };
  direction: { id: string; name: string };
  measure: NormMeasure;
  /** Норматив, по которому видна строка: из него берутся подписи показателя */
  sample: CapacityNormResponse;
};

type Qualification = EmployeeResponse['specializations'][number];

/**
 * Какие нормативы может получить сотрудник на дату: по каждой его специализации
 * и направлению — каждый показатель, у которого есть личный или базовый норматив.
 * Значение строки выбирает backend; здесь только перечень вопросов к нему.
 *
 * @param candidates личные нормативы сотрудника и базовые его специализаций,
 *   действующие на дату
 * @param fits подходит ли специализация направлению (у неё могут быть свои)
 */
export function applicableRows(
  employee: Pick<EmployeeResponse, 'specializations' | 'directions'>,
  candidates: readonly CapacityNormResponse[],
  fits: (specializationId: string, directionId: string) => boolean,
): ApplicableRow[] {
  const rows = new Map<string, ApplicableRow>();
  const levelFits = (norm: CapacityNormResponse, own: Qualification) =>
    norm.level === null || norm.level === own.level;
  for (const qualification of employee.specializations) {
    for (const direction of employee.directions) {
      if (!fits(qualification.id, direction.id)) continue;
      for (const norm of candidates) {
        if (
          (norm.specialization &&
            norm.specialization.id !== qualification.id) ||
          (!norm.specialization && norm.projectRole) ||
          (norm.direction && norm.direction.id !== direction.id) ||
          !levelFits(norm, qualification)
        )
          continue;
        const measure = measureOf(norm);
        const key = [qualification.id, direction.id, measureKey(measure)].join(
          '/',
        );
        if (!rows.has(key))
          rows.set(key, {
            key,
            specialization: qualification,
            direction,
            measure,
            sample: norm,
          });
      }
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      a.specialization.name.localeCompare(b.specialization.name, 'ru') ||
      a.direction.name.localeCompare(b.direction.name, 'ru') ||
      a.key.localeCompare(b.key),
  );
}

/**
 * Начальные значения личного норматива: показатель строки и действующее значение
 * как подсказка. Без строки — пустая форма для первой специализации сотрудника.
 */
export function personalValues(
  employee: Pick<EmployeeResponse, 'specializations' | 'directions'>,
  row?: ApplicableRow,
  current?: CapacityNormResponse | null,
): NormForm {
  const empty = normValues(undefined);
  if (!row)
    return {
      ...empty,
      specializationId: employee.specializations[0]?.id ?? '',
      directionId: employee.directions[0]?.id ?? '',
    };
  const { measure } = row;
  return {
    ...empty,
    ...(current ? versionValues(current) : {}),
    specializationId: row.specialization.id,
    directionId: row.direction.id,
    context: measure.context as NormForm['context'],
    metric: measure.metric,
    workUnitId: measure.workUnitId ?? '',
    periodCount:
      measure.periodCount === null ? '' : String(measure.periodCount),
    periodUnit: measure.periodUnit ?? '',
    validFrom: today(),
  };
}
