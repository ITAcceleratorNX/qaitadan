import type { VolumeFigures } from '../domain/volume-balance';

/** Статусы, в которых план задачи держит резерв (ADR-28 D2). */
export const OPEN_TASK_STATUSES = [
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_REVIEW',
  'REWORK',
] as const;

export interface AssignmentState {
  readonly id: string;
  readonly employeeId: string;
  /** Подтверждённое назначение действует на дату: `[valid_from, valid_to)`. */
  readonly active: boolean;
  /** Закреплённая версия условий оплаты; `null` — «Не согласована». */
  readonly paymentTermId: string | null;
}

/** Строка распределения периода с цифрами для экрана объёмов. */
export interface AllocationVolumeRow extends VolumeFigures {
  readonly scopeItemId: string;
  readonly itemName: string;
  readonly workUnitId: string | null;
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly employeeName: string;
  /** Подтверждённое назначение действует на дату запроса. */
  readonly active: boolean;
}

/** Действующее назначение сотрудника с периодом проекта на дату (загрузка, ADR-28 D5). */
export interface EmployeeLoadAssignment {
  readonly employeeId: string;
  readonly assignmentId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly directionId: string;
  readonly projectRoleId: string;
  readonly roleName: string;
  readonly specializationId: string | null;
  readonly periodId: string | null;
  readonly startsOn: Date | null;
  readonly endsOn: Date | null;
}
export interface EmployeeLoadItem extends VolumeFigures {
  readonly assignmentId: string;
  readonly scopeItemId: string;
  readonly itemName: string;
  readonly workUnitId: string | null;
}

/**
 * Объёмы задач проекта. Projects не импортирует Work (ADR-24): реализация читает
 * таблицы задач и приёмок SQL read-моделью, как `ScopeFacts`.
 */
export abstract class TaskVolumeReader {
  /**
   * Назначение исполнителя для учитываемой задачи: подтверждённое, действующее на дату,
   * с распределением позиции. Без явного выбора оно должно быть единственным.
   */
  abstract allocation(
    projectId: string,
    scopeItemId: string,
    employeeId: string,
    assignmentId: string | null | undefined,
    day: Date,
  ): Promise<string>;
  /** Назначение без проверки доступа: вызывается под блокировкой проекта. */
  abstract assignment(id: string, day: Date): Promise<AssignmentState>;
  /** Пользователь действующего SMM проекта на дату — согласующий выезда (ТЗ §10). */
  abstract shootApprover(projectId: string, day: Date): Promise<string | null>;
  /** Период начался: работу будущего периода не сдают и не принимают. */
  abstract periodStarted(periodId: string, day: Date): Promise<boolean>;
  /** Цифры позиции; резерв задачи `excludeTaskId` не учитывается. */
  abstract figures(
    scopeItemId: string,
    assignmentId: string,
    excludeTaskId?: string,
  ): Promise<VolumeFigures>;
  /**
   * Распределения позиций периода (без него — последнего) с цифрами. `employeeId` —
   * только назначения этого сотрудника.
   */
  abstract allocations(
    projectId: string,
    periodId: string | null,
    employeeId: string | null,
    day: Date,
  ): Promise<AllocationVolumeRow[]>;
  /**
   * Загрузка сотрудников на дату: действующие подтверждённые назначения, период проекта
   * на дату и распределённые им позиции этого периода. Один запрос на страницу.
   */
  abstract employeeLoad(
    employeeIds: readonly string[],
    day: Date,
  ): Promise<{
    assignments: EmployeeLoadAssignment[];
    items: EmployeeLoadItem[];
  }>;
}
