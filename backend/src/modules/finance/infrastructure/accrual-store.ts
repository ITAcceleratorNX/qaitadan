import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { claimVersion } from '../../../platform/records';
import {
  businessDateToUtc,
  toBusinessDate,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  AccrualStore,
  type AccrualPeriodState,
  type CalculatedAccrual,
  type PieceSource,
  type StoredAccrual,
} from '../application/accrual-store';
import {
  AdjustmentStore,
  type GeneralAdjustment,
  type LockedSource,
} from '../application/accrual-adjustments.service';
import type { AdjustmentAmounts } from '../domain/accruals/adjustment';

const STORED = {
  id: true,
  kind: true,
  status: true,
  employeeId: true,
  taskAcceptanceId: true,
  accrualMonth: true,
  currency: true,
  amount: true,
  amountKzt: true,
  blockerCode: true,
  basisConfirmedAt: true,
  version: true,
} as const satisfies Prisma.AccrualSelect;

function present(
  row: Prisma.AccrualGetPayload<{ select: typeof STORED }>,
): StoredAccrual {
  return {
    ...row,
    accrualMonth: utcToBusinessDate(row.accrualMonth),
    amount: row.amount?.toFixed(2) ?? null,
    amountKzt: row.amountKzt?.toFixed(2) ?? null,
  };
}

/** Колонки расчёта: одинаковы при создании и пересчёте строки. */
function calculated({
  line,
  amountKzt,
  fxRate,
  fxRateDate,
}: CalculatedAccrual) {
  return {
    status: line.status,
    currency: line.currency,
    amount: line.amount,
    amountKzt,
    fxRate,
    fxRateDate: fxRateDate === null ? null : businessDateToUtc(fxRateDate),
    blockerCode: line.blockerCode,
    quantity: line.quantity,
    unitRate: line.unitRate,
    factor: line.factor,
    workingDays: line.workingDays,
    monthWorkingDays: line.monthWorkingDays,
    breakdown: line.breakdown as Prisma.InputJsonObject,
    formulaVersion: line.formulaVersion,
  };
}

/**
 * Начисления и их источники. Таблицы приёмок, сдач и условий читаются только на чтение:
 * импорт Work из Finance дал бы цикл модулей (ADR-29 D1, прецедент — task-volumes.ts).
 */
@Injectable()
export class PrismaAccrualStore extends AccrualStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async pieceSource(acceptanceId: string): Promise<PieceSource | null> {
    const row = await this.txHost.tx.taskAcceptance.findUnique({
      where: { id: acceptanceId },
      select: {
        id: true,
        employeeId: true,
        projectPeriodId: true,
        assignmentId: true,
        acceptedAt: true,
        acceptedVolume: true,
        workUnitId: true,
        task: {
          select: {
            projectId: true,
            project: { select: { direction: { select: { adwavePay: true } } } },
          },
        },
        submission: {
          select: {
            items: {
              select: { position: true, durationSeconds: true },
              orderBy: { position: 'asc' },
            },
          },
        },
        paymentTerm: {
          select: {
            id: true,
            scheme: true,
            currency: true,
            unitRate: true,
            workUnitId: true,
            tierBasis: true,
            tiers: { orderBy: { fromVolume: 'asc' } },
          },
        },
      },
    });
    if (!row) return null;
    const term = row.paymentTerm;
    return {
      acceptanceId: row.id,
      employeeId: row.employeeId,
      projectId: row.task.projectId,
      adwavePay: row.task.project?.direction.adwavePay ?? false,
      projectPeriodId: row.projectPeriodId,
      assignmentId: row.assignmentId,
      acceptedOn: toBusinessDate(row.acceptedAt),
      workUnitId: row.workUnitId,
      volume: row.acceptedVolume.toString(),
      items: row.submission.items,
      term: term && {
        ...term,
        unitRate: term.unitRate?.toString() ?? null,
        tiers: term.tiers.map((tier) => ({
          fromVolume: tier.fromVolume.toString(),
          toVolume: tier.toVolume?.toString() ?? null,
          fromInclusive: tier.fromInclusive,
          toInclusive: tier.toInclusive,
          rate: tier.rate.toFixed(2),
        })),
      },
    };
  }

  async lockMonth(month: string): Promise<AccrualPeriodState> {
    const day = businessDateToUtc(month);
    await this.txHost.tx.$executeRaw`
      INSERT INTO accrual_periods (month, updated_at) VALUES (${day}::date, now())
      ON CONFLICT (month) DO NOTHING`;
    const [period] = await this.txHost.tx.$queryRaw<
      [{ status: AccrualPeriodState }]
    >`SELECT status::text AS status FROM accrual_periods WHERE month = ${day}::date FOR SHARE`;
    return period.status;
  }

  async findByKey(idempotencyKey: string) {
    const row = await this.txHost.tx.accrual.findUnique({
      where: { idempotencyKey },
      select: STORED,
    });
    return row && present(row);
  }

  async create(row: CalculatedAccrual) {
    const { line } = row;
    return present(
      await this.txHost.tx.accrual.create({
        data: {
          ...calculated(row),
          kind: line.kind,
          idempotencyKey: line.idempotencyKey,
          accrualMonth: businessDateToUtc(line.accrualMonth),
          employeeId: row.employeeId,
          projectId: row.projectId,
          projectPeriodId: row.projectPeriodId,
          assignmentId: row.assignmentId,
          paymentTermId: row.paymentTermId,
          taskAcceptanceId: row.taskAcceptanceId,
          segmentFrom: row.segmentFrom && businessDateToUtc(row.segmentFrom),
          unitNo: row.unitNo,
          createdById: row.actorUserId,
        },
        select: STORED,
      }),
    );
  }

  async findById(id: string) {
    const row = await this.txHost.tx.accrual.findUnique({
      where: { id },
      select: STORED,
    });
    return row && present(row);
  }

  claim(id: string, version: number) {
    return claimVersion(this.txHost.tx.accrual, id, version);
  }

  async confirmBasis(id: string, actorUserId: string, at: Date) {
    return present(
      await this.txHost.tx.accrual.update({
        where: { id },
        data: { basisConfirmedById: actorUserId, basisConfirmedAt: at },
        select: STORED,
      }),
    );
  }

  async recalculate(
    id: string,
    row: CalculatedAccrual,
    { keepBasis } = { keepBasis: false },
  ) {
    return present(
      await this.txHost.tx.accrual.update({
        where: { id },
        data: {
          ...calculated(row),
          paymentTermId: row.paymentTermId,
          // Сумма или основание другие: подтверждение основания нужно заново
          ...(!keepBasis && {
            basisConfirmedById: null,
            basisConfirmedAt: null,
          }),
          version: { increment: 1 },
        },
        select: STORED,
      }),
    );
  }

  async cancel(id: string) {
    return present(
      await this.txHost.tx.accrual.update({
        where: { id },
        data: { status: 'CANCELLED', version: { increment: 1 } },
        select: STORED,
      }),
    );
  }
}

/** Корректировка наследует основание исходной строки; совпадение сверяет триггер. */
@Injectable()
export class PrismaAdjustmentStore extends AdjustmentStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async lockSource(id: string): Promise<LockedSource | null> {
    const locked = await this.txHost.tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM accruals WHERE id = ${id}::uuid FOR UPDATE`;
    if (locked.length === 0) return null;
    const [row, adjusted, adjustments] = await Promise.all([
      this.txHost.tx.accrual.findUniqueOrThrow({ where: { id } }),
      this.txHost.tx.accrual.aggregate({
        where: { adjustsAccrualId: id, status: { not: 'CANCELLED' } },
        _sum: { amount: true },
      }),
      this.txHost.tx.accrual.count({ where: { adjustsAccrualId: id } }),
    ]);
    return {
      id: row.id,
      employeeId: row.employeeId,
      projectId: row.projectId,
      kind: row.kind,
      status: row.status,
      accrualMonth: utcToBusinessDate(row.accrualMonth),
      amount: row.amount?.toFixed(2) ?? null,
      currency: row.currency,
      fxRate: row.fxRate?.toString() ?? null,
      adjusted: (adjusted._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
      adjustments,
    };
  }

  async create(
    sourceId: string,
    month: string,
    amounts: AdjustmentAmounts,
    reason: string,
    actorUserId: string,
  ) {
    const source = await this.txHost.tx.accrual.findUniqueOrThrow({
      where: { id: sourceId },
    });
    return present(
      await this.txHost.tx.accrual.create({
        data: {
          kind: 'ADJUSTMENT',
          status: 'DRAFT',
          adjustsAccrualId: source.id,
          idempotencyKey: amounts.idempotencyKey,
          accrualMonth: businessDateToUtc(month),
          employeeId: source.employeeId,
          projectId: source.projectId,
          projectPeriodId: source.projectPeriodId,
          reportingPeriodId: source.reportingPeriodId,
          paymentTermId: source.paymentTermId,
          taskAcceptanceId: source.taskAcceptanceId,
          assignmentId: source.assignmentId,
          currency: source.currency,
          fxRate: source.fxRate,
          fxRateDate: source.fxRateDate,
          amount: amounts.amount,
          amountKzt: amounts.amountKzt,
          comment: reason,
          createdById: actorUserId,
        },
        select: STORED,
      }),
    );
  }

  async createGeneral(input: GeneralAdjustment) {
    return present(
      await this.txHost.tx.accrual.create({
        data: {
          ...input.work,
          employeeId: input.employeeId,
          currency: 'KZT',
          amount: input.amount,
          amountKzt: input.amount,
          kind: 'ADJUSTMENT',
          status: 'DRAFT',
          idempotencyKey: `adjust:${randomUUID()}`,
          accrualMonth: businessDateToUtc(input.month),
          comment: input.reason,
          createdById: input.actorUserId,
        },
        select: STORED,
      }),
    );
  }
}
