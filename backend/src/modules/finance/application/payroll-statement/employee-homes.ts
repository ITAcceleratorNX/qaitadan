import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type BusinessDate,
  utcToBusinessDate,
} from '../../../../platform/time/business-date';
import {
  type EmployeeHome,
  employeeHome,
  type Membership,
  type SalaryDirectionChoice,
} from '../../domain/payroll-statement';

export interface EmployeeSalaryChoices {
  readonly memberships: readonly Membership[];
  readonly choices: readonly SalaryDirectionChoice[];
}

/** Направления сотрудников и записи о том, где учитывается их оклад (ADR-37 п. 3). */
@Injectable()
export class EmployeeHomes {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /** Куда относятся строки сотрудников без проекта, если смотреть из этого направления. */
  async seenFrom(
    directionId: string,
    month: BusinessDate,
    employeeIds: readonly string[],
  ): Promise<ReadonlyMap<string, EmployeeHome>> {
    const found = await this.choices(employeeIds);
    return new Map(
      [...found].map(([id, { memberships, choices }]) => [
        id,
        employeeHome(directionId, month, memberships, choices),
      ]),
    );
  }

  async choices(
    employeeIds: readonly string[],
  ): Promise<ReadonlyMap<string, EmployeeSalaryChoices>> {
    const rows = await this.txHost.tx.employee.findMany({
      where: { id: { in: [...employeeIds] } },
      select: {
        id: true,
        directions: {
          select: {
            directionId: true,
            direction: { select: { adwavePay: true } },
          },
        },
        salaryDirections: {
          select: { directionId: true, effectiveMonth: true, versionNo: true },
        },
      },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        {
          memberships: row.directions.map(({ directionId, direction }) => ({
            directionId,
            adwavePay: direction.adwavePay,
          })),
          choices: row.salaryDirections.map((choice) => ({
            ...choice,
            effectiveMonth: utcToBusinessDate(choice.effectiveMonth),
          })),
        },
      ]),
    );
  }
}
