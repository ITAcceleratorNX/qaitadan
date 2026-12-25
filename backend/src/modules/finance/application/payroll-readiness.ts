import { Injectable } from '@nestjs/common';
import type { PayPercent } from '../domain/pay-percent';
import type {
  PayrollGap,
  PayrollReadinessCode,
} from '../domain/payroll-components';
import type { PayrollInputFilter } from './payroll-input-sources';
import { PayrollInputs } from './payroll-inputs';

/** Готовность участия к расчёту — без сумм и условий. */
export interface AssignmentReadiness {
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly projectId: string;
  readonly periodId: string;
  readonly readiness: PayrollReadinessCode;
  /** Чего не хватает: показывать только тем, кто видит условия оплаты. */
  readonly gaps: readonly PayrollGap[];
  /** Процент последнего отрезка периода; null — ставки за проект нет. */
  readonly payPercent: PayPercent | null;
}

/**
 * Пометка «Требует уточнения» для команды проекта и загрузки (ТЗ Production 3.1 §5). Проекты
 * AdWave сюда не попадают. Права проверяет вызывающий модуль.
 */
@Injectable()
export class PayrollReadiness {
  constructor(private readonly inputs: PayrollInputs) {}

  async find(filter: PayrollInputFilter): Promise<AssignmentReadiness[]> {
    const rows = await this.inputs.collect(filter);
    return rows.map((row) => {
      const components = row.segments
        .flatMap((segment) => segment.components)
        .filter(({ component }) => component !== 'SALARY');
      return {
        assignmentId: row.assignment.id,
        employeeId: row.recipient.employeeId,
        projectId: row.project.id,
        periodId: row.period.id,
        readiness: row.readiness,
        gaps: [...new Set(components.flatMap(({ gaps }) => gaps))],
        payPercent:
          row.segments
            .at(-1)
            ?.components.find(({ component }) => component === 'PROJECT_RATE')
            ?.payPercent ?? null,
      };
    });
  }
}
