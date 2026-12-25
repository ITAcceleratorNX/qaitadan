import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { EnumCode } from '../../../directory';

interface PayrollChange {
  readonly source: EnumCode<'payrollChangeSource'>;
  readonly sourceId: string;
  readonly actorId: string;
}

/**
 * Очередь изменений (ADR-36 п. 9). Запись добавляется в транзакции самой правки: откат правки
 * уберёт и её. Правка не ждёт расчёт, поэтому таблица здесь только пополняется.
 */
@Injectable()
export class PayrollChanges {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /** Правка проекта или его команды. Проекты AdWave обновляет расчёт 2.2. */
  async inProject(
    change: PayrollChange & {
      readonly projectId: string;
      readonly employeeId?: string;
    },
  ): Promise<void> {
    const project = await this.txHost.tx.project.findFirst({
      where: { id: change.projectId, direction: { adwavePay: false } },
      select: { directionId: true },
    });
    if (project) await this.add(change, [project.directionId]);
  }

  /** Условия и суммы сотрудника: все направления, где он состоит или работал в проектах. */
  async ofEmployee(
    change: PayrollChange & { readonly employeeId: string },
  ): Promise<void> {
    const { employeeId } = change;
    const directions = await this.txHost.tx.direction.findMany({
      where: {
        adwavePay: false,
        OR: [
          { employees: { some: { employeeId } } },
          { projects: { some: { assignments: { some: { employeeId } } } } },
          {
            projects: {
              some: { deal: { responsible: { employee: { id: employeeId } } } },
            },
          },
        ],
      },
      select: { id: true },
    });
    await this.add(
      change,
      directions.map(({ id }) => id),
    );
  }

  /** Правила направления; без направления — календарь, общий для всех. */
  async everywhere(
    change: PayrollChange & { readonly directionId?: string },
  ): Promise<void> {
    const { directionId, ...rest } = change;
    const directions = await this.txHost.tx.direction.findMany({
      where: { id: directionId, adwavePay: false },
      select: { id: true },
    });
    await this.add(
      rest,
      directions.map(({ id }) => id),
    );
  }

  private async add(
    change: PayrollChange & {
      readonly projectId?: string;
      readonly employeeId?: string;
    },
    directionIds: readonly string[],
  ): Promise<void> {
    if (!directionIds.length) return;
    await this.txHost.tx.payrollChange.createMany({
      data: directionIds.map((directionId) => ({ ...change, directionId })),
    });
  }
}
