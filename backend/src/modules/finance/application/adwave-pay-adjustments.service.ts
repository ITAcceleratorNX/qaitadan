import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { randomUUID } from 'node:crypto';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import { AdwavePayrollService } from './adwave-payroll.service';
import { AdwavePayrollChanges } from './adwave-payroll-changes';
import { AdwavePayrollStaleness } from './adwave-payroll-staleness';

export interface AdjustmentFields {
  readonly directionId?: string;
  readonly employeeId: string;
  readonly projectId?: string | null;
  readonly projectRoleId?: string | null;
  readonly targetMonth: BusinessDate;
  readonly kind: 'ADJUSTMENT' | 'PENALTY';
  /** Поправка — со знаком; штраф — положительное число */
  readonly amount: string;
  readonly reason: string;
  /** Перенос: сумма списывается у employeeId и начисляется получателю встречной записью */
  readonly transferToEmployeeId?: string | null;
  /** Позднее исправление: ведомость закрытого месяца, к строке которой относится поправка */
  readonly sourceStatementId?: string | null;
}

export interface OpeningBalanceFields {
  readonly directionId?: string;
  readonly employeeId: string;
  readonly month: BusinessDate;
  readonly amount: string;
  readonly source: string;
  readonly comment?: string | null;
  /** version из ответа; 0 — остатка ещё нет */
  readonly version: number;
}

const MONEY = /^-?\d{1,12}(\.\d{1,2})?$/;
const day = utcToBusinessDate;

/**
 * Ручные изменения AdWave (ТЗ 2.2 §6): поправки, штрафы, переносы между сотрудниками и
 * входящий остаток прежнего реестра. Запись поправки не меняется — отмена встречной.
 * Подтверждённые и закрытые месяцы не принимают новых записей. Черновики затронутых
 * месяцев помечаются «Нужен пересчёт».
 */
@Injectable()
export class AdwavePayAdjustmentsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly payroll: AdwavePayrollService,
    private readonly staleness: AdwavePayrollStaleness,
    private readonly changes: AdwavePayrollChanges,
    private readonly audit: AuditWriter,
  ) {}

  async list(access: AccessContext, month: BusinessDate, directionId?: string) {
    const id = await this.payroll.direction(
      access,
      P.ACCRUAL_BASIS_READ,
      directionId,
    );
    const rows = await this.txHost.tx.adwavePayAdjustment.findMany({
      where: {
        directionId: id,
        targetMonth: businessDateToUtc(firstDayOfMonth(month)),
      },
      include: { employee: { select: { fullName: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      employeeName: r.employee.fullName,
      projectId: r.projectId,
      projectRoleId: r.projectRoleId,
      targetMonth: day(r.targetMonth),
      kind: r.kind,
      amount: r.amount.toFixed(2),
      reason: r.reason,
      transferId: r.transferId,
      sourceStatementId: r.sourceStatementId,
      createdById: r.createdById,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async create(access: AccessContext, fields: AdjustmentFields) {
    const directionId = await this.payroll.direction(
      access,
      P.ACCRUAL_ADJUST,
      fields.directionId,
    );
    const month = firstDayOfMonth(fields.targetMonth);
    if (!MONEY.test(fields.amount) || /^-?0+(\.0+)?$/.test(fields.amount))
      throw new DomainError('ADWAVE_ADJUSTMENT_INVALID', { field: 'amount' });
    if (fields.kind === 'PENALTY' && fields.amount.startsWith('-'))
      throw new DomainError('ADWAVE_ADJUSTMENT_INVALID', { field: 'amount' });
    const transfer = fields.transferToEmployeeId ?? null;
    if (
      transfer &&
      (fields.kind !== 'ADJUSTMENT' || transfer === fields.employeeId)
    )
      throw new DomainError('ADWAVE_ADJUSTMENT_INVALID', {
        field: 'transferToEmployeeId',
      });
    return this.txHost.withTransaction(async () => {
      await this.changes.lock(directionId);
      await this.staleness.assertMonthOpen(directionId, month);
      const transferId = transfer ? randomUUID() : null;
      const sourceStatementId = await this.sourceStatement(
        directionId,
        fields.sourceStatementId ?? null,
        fields.employeeId,
      );
      const base = {
        directionId,
        projectId: fields.projectId ?? null,
        projectRoleId: fields.projectRoleId ?? null,
        targetMonth: businessDateToUtc(month),
        kind: fields.kind,
        reason: fields.reason,
        transferId,
        sourceStatementId,
        createdById: access.userId,
      };
      const rows = [
        {
          ...base,
          employeeId: fields.employeeId,
          amount: transfer ? negate(fields.amount) : fields.amount,
        },
        ...(transfer
          ? [{ ...base, employeeId: transfer, amount: positive(fields.amount) }]
          : []),
      ];
      const ids: string[] = [];
      for (const data of rows) {
        const created = await this.txHost.tx.adwavePayAdjustment.create({
          data,
        });
        ids.push(created.id);
        await this.audit.recordChange({
          entityType: 'AdwavePayAdjustment',
          entityId: created.id,
          before: null,
          after: {
            employeeId: data.employeeId,
            targetMonth: month,
            kind: data.kind,
            amount: created.amount.toFixed(2),
            transferId,
            sourceStatementId,
          },
          reason: fields.reason,
        });
      }
      await this.changes.detect(directionId, {
        type: 'ADJUSTMENT',
        id: ids[0],
        projectId: fields.projectId ?? undefined,
      });
      return { ids, transferId, affectedMonths: [month] };
    });
  }

  async saveOpeningBalance(
    access: AccessContext,
    fields: OpeningBalanceFields,
  ) {
    const directionId = await this.payroll.direction(
      access,
      P.ACCRUAL_ADJUST,
      fields.directionId,
    );
    const month = firstDayOfMonth(fields.month);
    if (!MONEY.test(fields.amount))
      throw new DomainError('ADWAVE_ADJUSTMENT_INVALID', { field: 'amount' });
    return this.txHost.withTransaction(async () => {
      await this.changes.lock(directionId);
      await this.staleness.assertMonthOpen(directionId, month);
      const db = this.txHost.tx;
      const key = {
        directionId,
        employeeId: fields.employeeId,
        month: businessDateToUtc(month),
      };
      const [locked] = await db.$queryRaw<{ version: number }[]>`
        SELECT version FROM adwave_opening_balances
        WHERE direction_id = ${directionId}::uuid AND employee_id = ${fields.employeeId}::uuid
          AND month = ${key.month} FOR UPDATE`;
      if ((locked?.version ?? 0) !== fields.version)
        throw new DomainError('CONCURRENT_MODIFICATION');
      const before = await db.adwaveOpeningBalance.findUnique({
        where: { directionId_employeeId_month: key },
      });
      const data = {
        amount: fields.amount,
        source: fields.source,
        comment: fields.comment ?? null,
        updatedById: access.userId,
      };
      const after = before
        ? await db.adwaveOpeningBalance.update({
            where: { directionId_employeeId_month: key },
            data: { ...data, version: { increment: 1 } },
          })
        : await db.adwaveOpeningBalance.create({ data: { ...data, ...key } });
      const view = (row: typeof after | null) =>
        row && {
          amount: row.amount.toFixed(2),
          source: row.source,
          comment: row.comment,
        };
      await this.audit.recordChange({
        entityType: 'AdwaveOpeningBalance',
        entityId: `${fields.employeeId}/${month}`,
        before: view(before),
        after: view(after) ?? {},
        reason: fields.source,
      });
      await this.changes.detect(directionId, {
        type: 'OPENING_BALANCE',
        id: `${fields.employeeId}/${month}`,
        versionBefore: before?.version ?? 0,
        versionAfter: after.version,
      });
      return {
        employeeId: after.employeeId,
        month,
        amount: after.amount.toFixed(2),
        version: after.version,
        affectedMonths: [month],
      };
    });
  }

  /**
   * Ссылка поздней поправки (ТЗ 2.3–2.4 §4): только на утверждённую или закрытую ведомость
   * того же направления, где этот сотрудник есть. Итог исходного месяца не меняется.
   */
  private async sourceStatement(
    directionId: string,
    statementId: string | null,
    employeeId: string,
  ) {
    if (!statementId) return null;
    const statement = await this.txHost.tx.adwavePayrollStatement.findUnique({
      where: { id: statementId },
      select: {
        directionId: true,
        status: true,
        revision: true,
        versions: { select: { revision: true, content: true } },
      },
    });
    const content = statement?.versions.find(
      (v) => v.revision === statement.revision,
    )?.content as { employees?: { employeeId: string }[] } | undefined;
    if (
      !statement ||
      statement.directionId !== directionId ||
      (statement.status !== 'APPROVED' && statement.status !== 'CLOSED') ||
      !content?.employees?.some((e) => e.employeeId === employeeId)
    )
      throw new DomainError('ADWAVE_ADJUSTMENT_INVALID', {
        field: 'sourceStatementId',
      });
    return statementId;
  }
}

const positive = (amount: string) => amount.replace(/^-/, '');
const negate = (amount: string) => `-${positive(amount)}`;
