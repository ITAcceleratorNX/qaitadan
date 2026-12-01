import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { BASE_CURRENCY } from '../../../platform/money/money';
import {
  type DatabaseClient,
  assertSelectable,
} from '../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { startPeriod } from '../../../platform/time/validity-period';
import { EmployeesFacade, type EnumCode } from '../../directory';

/**
 * Какие поля нужны каждой схеме, проверяет БД: ck_payment_terms_scheme_fields.
 * Непереданное поле — пустое.
 */
export interface PaymentTermFields {
  readonly scheme: EnumCode<'paymentScheme'>;
  /** Суммы строкой, чтобы не терять точность. */
  readonly fixedAmount?: string | null;
  readonly perProjectAmount?: string | null;
  readonly unitRate?: string | null;
  readonly workUnitId?: string | null;
  readonly currency?: string;
  readonly comment?: string | null;
}

export interface NewPaymentTerm extends PaymentTermFields {
  readonly validFrom: BusinessDate;
}

const SELECT = {
  id: true,
  employeeId: true,
  scheme: true,
  fixedAmount: true,
  perProjectAmount: true,
  unitRate: true,
  workUnit: { select: { id: true, code: true, name: true } },
  currency: true,
  validFrom: true,
  validTo: true,
  comment: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** Условия без назначения; индивидуальные условия на проекте появятся в PR-5. */
const base = (employeeId: string) => ({ employeeId, assignmentId: null });

const findTerms = (db: DatabaseClient, employeeId: string) =>
  db.paymentTerm.findMany({ where: base(employeeId), select: SELECT });

type TermRecord = Awaited<ReturnType<typeof findTerms>>[number];

/**
 * Базовые условия оплаты сотрудника. Новые условия действуют с указанной даты, прежние
 * заканчиваются накануне и остаются в истории. Ошибку в суммах исправляет correct():
 * прежние значения остаются в журнале. Снимки в проектах при этом не меняются.
 */
@Injectable()
export class PaymentTermsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly employees: EmployeesFacade,
    private readonly audit: AuditWriter,
  ) {}

  async findAll(access: AccessContext, employeeId: string, page: PageRequest) {
    await this.employees.assertInScope(access, P.COMPENSATION_READ, employeeId);
    const where = base(employeeId);
    const { paymentTerm } = this.txHost.tx;
    const [items, total] = await Promise.all([
      paymentTerm.findMany({
        where,
        select: SELECT,
        orderBy: { validFrom: 'desc' },
        ...pageWindow(page),
      }),
      paymentTerm.count({ where }),
    ]);
    return toPage(items.map(toView), total, page);
  }

  create(
    { userId }: AccessContext,
    employeeId: string,
    { validFrom, ...fields }: NewPaymentTerm,
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await this.employees.assertEditable(employeeId);
      const data = await this.toData(fields);

      const terms = (await findTerms(db, employeeId)).map(toView);
      const { interrupted, validTo } = startPeriod(terms, validFrom);
      if (interrupted) {
        await this.change(interrupted.period, {
          validTo: businessDateToUtc(interrupted.endsOn),
        });
      }

      const created = toView(
        await db.paymentTerm.create({
          data: {
            ...base(employeeId),
            ...data,
            validFrom: businessDateToUtc(validFrom),
            validTo: validTo && businessDateToUtc(validTo),
            createdById: userId,
          },
          select: SELECT,
        }),
      );
      await this.recordChange(null, created);
      return created;
    });
  }

  /** Заменяет схему и суммы целиком. Даты не меняются: для другой даты нужны новые условия. */
  correct(employeeId: string, id: string, fields: PaymentTermFields) {
    return this.txHost.withTransaction(async () => {
      await this.employees.assertEditable(employeeId);
      const before = await this.txHost.tx.paymentTerm.findFirst({
        where: { id, ...base(employeeId) },
        select: SELECT,
      });
      if (!before) throw new DomainError('NOT_FOUND');
      return this.change(
        toView(before),
        await this.toData(fields, before.workUnit?.id),
      );
    });
  }

  private async change(
    before: TermView,
    data: Partial<Awaited<ReturnType<PaymentTermsService['toData']>>> & {
      validTo?: Date;
    },
  ): Promise<TermView> {
    const after = toView(
      await this.txHost.tx.paymentTerm.update({
        where: { id: before.id },
        data,
        select: SELECT,
      }),
    );
    await this.recordChange(before, after);
    return after;
  }

  private async toData(fields: PaymentTermFields, currentWorkUnitId?: string) {
    await assertSelectable(
      this.txHost.tx.workUnit,
      'WORK_UNIT_NOT_AVAILABLE',
      [fields.workUnitId],
      [currentWorkUnitId],
    );
    return {
      scheme: fields.scheme,
      fixedAmount: fields.fixedAmount ?? null,
      perProjectAmount: fields.perProjectAmount ?? null,
      unitRate: fields.unitRate ?? null,
      workUnitId: fields.workUnitId ?? null,
      currency: fields.currency ?? BASE_CURRENCY,
      comment: fields.comment ?? null,
    };
  }

  private recordChange(before: TermView | null, after: TermView) {
    return this.audit.recordChange({
      entityType: 'PaymentTerm',
      entityId: after.id,
      before,
      after,
    });
  }
}

function toView(term: TermRecord) {
  return {
    ...term,
    fixedAmount: term.fixedAmount?.toFixed(2) ?? null,
    perProjectAmount: term.perProjectAmount?.toFixed(2) ?? null,
    unitRate: term.unitRate?.toFixed(2) ?? null,
    validFrom: utcToBusinessDate(term.validFrom),
    validTo: term.validTo && utcToBusinessDate(term.validTo),
  };
}

type TermView = ReturnType<typeof toView>;
