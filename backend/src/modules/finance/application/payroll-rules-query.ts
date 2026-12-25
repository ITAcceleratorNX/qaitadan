import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import type { DatabaseClient } from '../../../platform/records';
import {
  type BusinessDate,
  addMonths,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import {
  INITIAL_PAYROLL_RULES,
  type PayrollRules,
  pickPayrollRules,
} from '../domain/payroll-rules';

const INCLUDE = {
  createdBy: { select: { fullName: true } },
  publishedBy: { select: { fullName: true } },
} as const;

const loadVersion = (db: DatabaseClient, id: string) =>
  db.payrollRuleSet.findUniqueOrThrow({ where: { id }, include: INCLUDE });
type VersionRow = Awaited<ReturnType<typeof loadVersion>>;

/** Правила, которые действуют в месяце, и версия, из которой они взяты. */
export interface MonthPayrollRules {
  /** null — у направления ещё нет версий, действуют начальные правила. */
  readonly versionId: string | null;
  readonly rules: PayrollRules;
}

/** Направление, которому правила зарплаты нужны: у AdWave свои схемы и своя ведомость. */
export async function payrollDirection(
  db: DatabaseClient,
  access: AccessContext,
  permission: Permission,
  directionId: string,
) {
  if (!access.allows(permission, directionId, {}))
    throw new DomainError('FORBIDDEN');
  const direction = await db.direction.findFirst({
    where: { id: directionId, adwavePay: false },
    select: { id: true, isActive: true },
  });
  if (!direction) throw new DomainError('PRODUCTION_DIRECTION_UNAVAILABLE');
  return direction;
}

/** Чтение правил зарплаты: версии направления и правила месяца. */
@Injectable()
export class PayrollRulesQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  async list(
    access: AccessContext,
    { directionId, ...page }: PageRequest & { readonly directionId: string },
  ) {
    await this.assertReadable(access, directionId);
    const where = { directionId };
    const [rows, total] = await Promise.all([
      this.txHost.tx.payrollRuleSet.findMany({
        where,
        include: INCLUDE,
        orderBy: { versionNo: 'desc' },
        ...pageWindow(page),
      }),
      this.txHost.tx.payrollRuleSet.count({ where }),
    ]);
    return toPage(rows.map(present), total, page);
  }

  async effective(
    access: AccessContext,
    directionId: string,
    month: BusinessDate,
  ) {
    await this.assertReadable(access, directionId);
    const [row, draft, earliestMonth] = await Promise.all([
      this.published(directionId, month),
      this.txHost.tx.payrollRuleSet.findFirst({
        where: { directionId, status: 'DRAFT' },
        include: INCLUDE,
      }),
      this.earliestMonth(),
    ]);
    return {
      month,
      rules: row ? pickPayrollRules(row) : INITIAL_PAYROLL_RULES,
      version: row && present(row),
      draft: draft && present(draft),
      earliestMonth,
    };
  }

  /** Для расчёта: права проверяет вызывающий. */
  async forMonth(
    directionId: string,
    month: BusinessDate,
  ): Promise<MonthPayrollRules> {
    const row = await this.published(directionId, month);
    return row
      ? { versionId: row.id, rules: pickPayrollRules(row) }
      : { versionId: null, rules: INITIAL_PAYROLL_RULES };
  }

  async version(id: string) {
    return present(await loadVersion(this.txHost.tx, id));
  }

  private assertReadable(access: AccessContext, directionId: string) {
    return payrollDirection(
      this.txHost.tx,
      access,
      P.FINANCE_PARAMETERS_READ,
      directionId,
    );
  }

  private published(directionId: string, month: BusinessDate) {
    return this.txHost.tx.payrollRuleSet.findFirst({
      where: {
        directionId,
        status: 'PUBLISHED',
        effectiveMonth: { lte: businessDateToUtc(month) },
      },
      include: INCLUDE,
      orderBy: { effectiveMonth: 'desc' },
    });
  }

  /** Первый месяц, с которого ещё можно начать версию; null — ограничений нет. */
  private async earliestMonth(): Promise<BusinessDate | null> {
    const locked = await this.txHost.tx.accrualPeriod.findFirst({
      where: { status: { not: 'OPEN' } },
      select: { month: true },
      orderBy: { month: 'desc' },
    });
    return locked && addMonths(utcToBusinessDate(locked.month), 1);
  }
}

function present(row: VersionRow) {
  return {
    id: row.id,
    directionId: row.directionId,
    versionNo: row.versionNo,
    effectiveMonth: utcToBusinessDate(row.effectiveMonth),
    status: row.status,
    rules: pickPayrollRules(row),
    reason: row.reason,
    version: row.version,
    createdByName: row.createdBy.fullName,
    createdAt: row.createdAt,
    publishedByName: row.publishedBy?.fullName ?? null,
    publishedAt: row.publishedAt,
  };
}
