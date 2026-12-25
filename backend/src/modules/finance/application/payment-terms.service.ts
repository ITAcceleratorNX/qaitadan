import Decimal from 'decimal.js';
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
import { IdempotentRequests } from '../../../platform/idempotency';
import { BASE_CURRENCY } from '../../../platform/money/money';
import {
  type DatabaseClient,
  assertSelectable,
} from '../../../platform/records';
import {
  type BusinessDate,
  addDays,
  businessDateToUtc,
  toBusinessDate,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { startPeriod } from '../../../platform/time/validity-period';
import {
  assertTracksDuration,
  assertWorkQuantities,
  continuePayRules,
  EmployeesFacade,
  type EnumCode,
  type PayRulesInput,
  resolvePayRules,
} from '../../directory';
import { assertSchemeFields } from '../domain/payment-term-fields';
import { PaymentTermHook } from './payment-term-hook';
import { PayrollChanges } from './production-payroll/payroll-changes';

/**
 * Какие поля нужны каждой схеме, проверяет БД: ck_payment_terms_scheme_fields.
 * Непереданное поле — пустое.
 */
export interface PaymentTermFields extends PayRulesInput {
  readonly scheme: EnumCode<'paymentScheme'>;
  readonly specializationId?: string | null;
  readonly directionId?: string | null;
  readonly baseRateCardId?: string | null;
  readonly plannedProjectsPerPerson?: number | null;
  readonly tiers?: readonly PaymentTermTierInput[];
  readonly reason: string;
  readonly tierUnitId?: string | null;
  /** Диапазоны по объёму или по длительности каждого ролика в секундах */
  readonly tierBasis?: EnumCode<'paymentTierBasis'>;
  /** Суммы строкой, чтобы не терять точность. */
  readonly fixedAmount?: string | null;
  readonly perProjectAmount?: string | null;
  readonly unitRate?: string | null;
  readonly workUnitId?: string | null;
  readonly currency?: string;
  readonly comment?: string | null;
}

export interface PaymentTermTierInput {
  readonly fromVolume: string;
  readonly toVolume?: string | null;
  readonly fromInclusive: boolean;
  readonly toInclusive: boolean;
  readonly rate: string;
}

export interface NewPaymentTerm extends PaymentTermFields {
  readonly validFrom: BusinessDate;
  /**
   * Индивидуальные условия этого назначения (ручная ставка, ADR-27 D5) вместо базовых.
   * Назначение — действующее, этого сотрудника; дата — в пределах назначения.
   */
  readonly assignmentId?: string | null;
}

type NewVersionFields = Omit<
  NewPaymentTerm,
  'specializationId' | 'directionId'
>;

export interface PaymentTermFilter extends PageRequest {
  readonly date?: BusinessDate;
  /** Индивидуальные условия назначения; без него — базовые условия сотрудника */
  readonly assignmentId?: string;
  readonly specializationId?: string;
  readonly directionId?: string;
  /** Вместе с точной областью вернуть общие условия, которые её покрывают */
  readonly includeCommon?: boolean;
  readonly scheme?: EnumCode<'paymentScheme'>;
  readonly workUnitId?: string;
}

export interface ApplicablePaymentTermQuery {
  readonly scheme: 'PER_PROJECT' | 'PER_UNIT' | 'MANUAL';
  readonly specializationId: string;
  readonly directionId: string;
  readonly workUnitId?: string;
  readonly volume?: string;
  readonly date: BusinessDate;
}

const SELECT = {
  id: true,
  employeeId: true,
  assignmentId: true,
  specialization: { select: { id: true, name: true } },
  direction: { select: { id: true, code: true, name: true } },
  baseRateCardId: true,
  plannedProjectsPerPerson: true,
  reason: true,
  version: true,
  createdById: true,
  createdBy: { select: { fullName: true } },
  scheme: true,
  fixedAmount: true,
  perProjectAmount: true,
  unitRate: true,
  rateBasis: true,
  payPercentSource: true,
  overLimitRule: true,
  commissionPercent: true,
  commissionBase: true,
  commissionEvent: true,
  commissionOnProlongation: true,
  tierBasis: true,
  workUnit: { select: { id: true, code: true, name: true } },
  tierUnit: { select: { id: true, code: true, name: true } },
  tiers: {
    orderBy: { fromVolume: 'asc' as const },
    select: {
      id: true,
      fromVolume: true,
      toVolume: true,
      fromInclusive: true,
      toInclusive: true,
      rate: true,
    },
  },
  currency: true,
  validFrom: true,
  validTo: true,
  comment: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Владелец условий: базовые условия сотрудника (`assignmentId` пуст) или индивидуальные
 * условия одного назначения. Версии и пересечения считаются внутри владельца.
 */
const owner = (employeeId: string, assignmentId: string | null = null) => ({
  employeeId,
  assignmentId,
});

/** Точная область; с общими — и условия без неё: они действуют, где нет более точных. */
const coveringScope = (id: string, includeCommon: boolean) =>
  includeCommon ? [id, null] : [id];

type TermScope = Pick<
  PaymentTermFields,
  'scheme' | 'specializationId' | 'directionId' | 'workUnitId'
> & { readonly assignmentId?: string | null };

const findTerms = (db: DatabaseClient, employeeId: string, scope: TermScope) =>
  db.paymentTerm.findMany({
    where: termScopeWhere(employeeId, scope),
    select: SELECT,
  });

function termScopeWhere(employeeId: string, scope: TermScope) {
  // У назначения одна ставка на дату (ex_payment_terms_individual_no_overlap), какой бы ни была схема
  if (scope.assignmentId) return owner(employeeId, scope.assignmentId);
  const salary = ['FIXED', 'FIXED_PLUS_PER_PROJECT'].includes(scope.scheme);
  return {
    ...owner(employeeId, scope.assignmentId),
    specializationId: scope.specializationId,
    directionId: scope.directionId,
    workUnitId: scope.workUnitId,
    scheme: salary
      ? {
          in: [
            'FIXED',
            'FIXED_PLUS_PER_PROJECT',
          ] as EnumCode<'paymentScheme'>[],
        }
      : scope.scheme,
  };
}

function sameScope(
  term: {
    scheme: EnumCode<'paymentScheme'>;
    specialization: { id: string } | null;
    direction: { id: string } | null;
    workUnit: { id: string } | null;
    assignmentId: string | null;
  },
  scope: TermScope,
) {
  const family = (scheme: EnumCode<'paymentScheme'>) =>
    ['FIXED', 'FIXED_PLUS_PER_PROJECT'].includes(scheme) ? 'SALARY' : scheme;
  if (term.assignmentId || scope.assignmentId)
    return term.assignmentId === (scope.assignmentId ?? null);
  return (
    family(term.scheme) === family(scope.scheme) &&
    (term.specialization?.id ?? null) === (scope.specializationId ?? null) &&
    (term.direction?.id ?? null) === (scope.directionId ?? null) &&
    (term.workUnit?.id ?? null) === (scope.workUnitId ?? null)
  );
}

type TermRecord = Awaited<ReturnType<typeof findTerms>>[number];

/**
 * Версии оплаты сотрудника. Каждая запись фиксирует собственные суммы и ссылку-источник;
 * новые периоды закрывают прежние внутри того же компонента и области.
 */
@Injectable()
export class PaymentTermsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly employees: EmployeesFacade,
    private readonly audit: AuditWriter,
    private readonly hook: PaymentTermHook,
    private readonly requests: IdempotentRequests,
    private readonly payroll: PayrollChanges,
  ) {}

  async findAll(
    access: AccessContext,
    employeeId: string,
    {
      date,
      specializationId,
      directionId,
      includeCommon = false,
      scheme,
      workUnitId,
      assignmentId,
      ...page
    }: PaymentTermFilter,
  ) {
    await this.employees.assertInScope(access, P.COMPENSATION_READ, employeeId);
    const day = date && businessDateToUtc(date);
    const where = {
      AND: [
        owner(employeeId, assignmentId?.toLowerCase()),
        { scheme, workUnitId },
        specializationId
          ? {
              OR: coveringScope(specializationId, includeCommon).map((id) => ({
                specializationId: id,
              })),
            }
          : {},
        directionId
          ? {
              OR: coveringScope(directionId, includeCommon).map((id) => ({
                directionId: id,
              })),
            }
          : {},
        day
          ? {
              validFrom: { lte: day },
              OR: [{ validTo: null }, { validTo: { gte: day } }],
            }
          : {},
      ],
    };
    const { paymentTerm } = this.txHost.tx;
    const [items, total] = await Promise.all([
      paymentTerm.findMany({
        where,
        select: SELECT,
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      paymentTerm.count({ where }),
    ]);
    return toPage(items.map(toView), total, page);
  }

  async findOne(access: AccessContext, employeeId: string, id: string) {
    await this.employees.assertInScope(access, P.COMPENSATION_READ, employeeId);
    const row = await this.txHost.tx.paymentTerm.findFirst({
      where: { id, employeeId },
      select: SELECT,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toView(row);
  }

  async history(
    access: AccessContext,
    employeeId: string,
    id: string,
    page: PageRequest,
  ) {
    const item = await this.findOne(access, employeeId, id);
    const where = termScopeWhere(employeeId, {
      assignmentId: item.assignmentId,
      scheme: item.scheme,
      specializationId: item.specialization?.id ?? null,
      directionId: item.direction?.id ?? null,
      workUnitId: item.workUnit?.id ?? null,
    });
    const db = this.txHost.tx.paymentTerm;
    const [items, total] = await Promise.all([
      db.findMany({
        where,
        select: SELECT,
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      db.count({ where }),
    ]);
    return toPage(items.map(toView), total, page);
  }

  async findApplicable(
    access: AccessContext,
    employeeId: string,
    query: ApplicablePaymentTermQuery,
  ) {
    await this.employees.assertInScope(access, P.COMPENSATION_READ, employeeId);
    const specializationId = query.specializationId.toLowerCase();
    const directionId = query.directionId.toLowerCase();
    const workUnitId = query.workUnitId?.toLowerCase() ?? null;
    if (
      (query.scheme === 'PER_UNIT' && !workUnitId) ||
      (query.scheme !== 'PER_UNIT' && (workUnitId || query.volume))
    )
      throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
    const employee = await this.txHost.tx.employee.findUnique({
      where: { id: employeeId },
      select: {
        isActive: true,
        isProjectPerformer: true,
        directions: { select: { directionId: true } },
        specializations: { select: { specializationId: true } },
      },
    });
    if (
      !employee?.isActive ||
      !employee.isProjectPerformer ||
      !employee.directions.some((row) => row.directionId === directionId) ||
      !employee.specializations.some(
        (row) => row.specializationId === specializationId,
      )
    )
      return null;
    const adwave = await this.txHost.tx.direction.count({
      where: { id: directionId, adwavePay: true },
    });
    if (adwave) return null;
    const incompatible = await this.txHost.tx.specialization.count({
      where: {
        id: specializationId,
        directions: { some: {} },
        NOT: { directions: { some: { directionId } } },
      },
    });
    if (incompatible) return null;

    const day = businessDateToUtc(query.date);
    const rows = await this.txHost.tx.paymentTerm.findMany({
      where: {
        AND: [
          owner(employeeId),
          {
            scheme:
              query.scheme === 'PER_PROJECT'
                ? { in: ['PER_PROJECT', 'FIXED_PLUS_PER_PROJECT'] }
                : query.scheme,
            workUnitId,
            validFrom: { lte: day },
            OR: [{ validTo: null }, { validTo: { gte: day } }],
          },
          { OR: [{ specializationId }, { specializationId: null }] },
          { OR: [{ directionId }, { directionId: null }] },
        ],
      },
      select: SELECT,
    });
    const ordered = rows.sort((a, b) => {
      if (Boolean(a.specialization) !== Boolean(b.specialization))
        return b.specialization ? 1 : -1;
      if (Boolean(a.direction) !== Boolean(b.direction))
        return b.direction ? 1 : -1;
      return a.id.localeCompare(b.id);
    });
    const selected = ordered[0];
    if (!selected) return null;
    const term = toView(selected);
    if (!term.tiers.length) return { ...term, applicableTier: null };
    if (!query.volume) return null;
    const volume = new Decimal(query.volume);
    const applicableTier = term.tiers.find((tier) => {
      const from = new Decimal(tier.fromVolume);
      const to = tier.toVolume && new Decimal(tier.toVolume);
      return (
        (volume.gt(from) || (tier.fromInclusive && volume.eq(from))) &&
        (!to || volume.lt(to) || (tier.toInclusive && volume.eq(to)))
      );
    });
    return applicableTier ? { ...term, applicableTier } : null;
  }

  create(
    access: AccessContext,
    employeeId: string,
    fields: NewPaymentTerm,
    key?: string,
  ) {
    return this.once(
      access,
      employeeId,
      {
        operation: 'payment-term.create',
        key,
        body: { employeeId, ...fields },
      },
      () => this.write(access, employeeId, fields),
    );
  }

  newVersion(
    access: AccessContext,
    employeeId: string,
    id: string,
    fields: NewVersionFields,
    key?: string,
  ) {
    return this.once(
      access,
      employeeId,
      { operation: 'payment-term.version', key, body: { id, ...fields } },
      () => this.append(access, employeeId, id, fields),
    );
  }

  correct(
    access: AccessContext,
    employeeId: string,
    id: string,
    fields: PaymentTermFields,
    key?: string,
  ) {
    return this.once(
      access,
      employeeId,
      { operation: 'payment-term.correct', key, body: { id, ...fields } },
      () => this.fix(access, employeeId, id, fields),
    );
  }

  /**
   * Повтор с тем же ключом не создаёт ещё одну версию (ТЗ Production 3.1 §6). Доступ
   * проверяется и при повторе, суммы читаются заново: в журнале ключей их нет.
   */
  private async once(
    access: AccessContext,
    employeeId: string,
    request: { operation: string; key?: string; body: unknown },
    action: () => ReturnType<PaymentTermsService['write']>,
  ) {
    await this.employees.assertInScope(
      access,
      P.COMPENSATION_WRITE,
      employeeId,
    );
    const { id, filled, missing } = await this.requests.run(
      { actorId: access.userId, ...request },
      async () => {
        const { id, projectRates } = await action();
        return { id, ...projectRates };
      },
    );
    const saved = await this.txHost.tx.paymentTerm.findUniqueOrThrow({
      where: { id },
      select: SELECT,
    });
    return { ...toView(saved), projectRates: { filled, missing } };
  }

  private async append(
    access: AccessContext,
    employeeId: string,
    id: string,
    fields: NewVersionFields,
  ) {
    const before = await this.txHost.tx.paymentTerm.findFirst({
      where: { id, employeeId },
      select: SELECT,
    });
    if (!before) throw new DomainError('NOT_FOUND');
    if (fields.validFrom <= utcToBusinessDate(before.validFrom))
      throw new DomainError('PAYMENT_TERMS_EXIST');
    if (
      fields.scheme !== before.scheme &&
      !(
        ['FIXED', 'FIXED_PLUS_PER_PROJECT'].includes(before.scheme) &&
        ['FIXED', 'FIXED_PLUS_PER_PROJECT'].includes(fields.scheme)
      )
    )
      throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
    if (
      fields.workUnitId !== undefined &&
      (fields.workUnitId?.toLowerCase() ?? null) !==
        (before.workUnit?.id ?? null)
    )
      throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
    return this.write(access, employeeId, {
      ...continued(before, fields),
      assignmentId: before.assignmentId,
      specializationId: before.specialization?.id ?? null,
      directionId: before.direction?.id ?? null,
      workUnitId: fields.workUnitId ?? before.workUnit?.id ?? null,
    });
  }

  private async fix(
    access: AccessContext,
    employeeId: string,
    id: string,
    fields: PaymentTermFields,
  ) {
    const before = await this.txHost.tx.paymentTerm.findFirst({
      where: { id, employeeId },
      select: SELECT,
    });
    if (!before) throw new DomainError('NOT_FOUND');
    const today = access.businessDate ?? toBusinessDate(new Date());
    const oldStart = utcToBusinessDate(before.validFrom);
    const validFrom = oldStart >= today ? addDays(oldStart, 1) : today;
    return this.write(
      access,
      employeeId,
      {
        ...continued(before, fields),
        assignmentId: before.assignmentId,
        specializationId: before.specialization?.id ?? null,
        directionId: before.direction?.id ?? null,
        workUnitId:
          fields.workUnitId === undefined && fields.scheme === 'PER_UNIT'
            ? (before.workUnit?.id ?? null)
            : fields.workUnitId,
        validFrom,
      },
      id,
    );
  }

  private write(
    access: AccessContext,
    employeeId: string,
    {
      validFrom,
      tiers = [],
      assignmentId: rawAssignment,
      ...input
    }: NewPaymentTerm,
    replacesId?: string,
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      const { userId } = access;
      if (!rawAssignment) await this.hook.lock(employeeId);
      // Сериализуем версии разных компонентов и изменения карточки сотрудника.
      await db.$queryRaw`SELECT id FROM employees WHERE id = ${employeeId}::uuid FOR NO KEY UPDATE`;
      await this.employees.assertInScope(
        access,
        P.COMPENSATION_WRITE,
        employeeId,
      );
      await this.employees.assertEditable(employeeId);
      const fields = {
        ...input,
        tierUnitId: input.tierUnitId?.toLowerCase() ?? null,
        specializationId: input.specializationId?.toLowerCase() ?? null,
        directionId: input.directionId?.toLowerCase() ?? null,
        baseRateCardId: input.baseRateCardId?.toLowerCase() ?? null,
        workUnitId: input.workUnitId?.toLowerCase() ?? null,
      };
      const assignmentId = rawAssignment?.toLowerCase() ?? null;
      const scope = {
        assignmentId,
        scheme: fields.scheme,
        specializationId: fields.specializationId,
        directionId: fields.directionId,
        workUnitId: fields.workUnitId,
      };
      const replaced = replacesId
        ? await db.paymentTerm.findFirst({
            where: { id: replacesId, employeeId },
            select: SELECT,
          })
        : null;
      if (replacesId && !replaced) throw new DomainError('NOT_FOUND');
      if (replaced) {
        const endsOn = addDays(validFrom, -1);
        if (
          endsOn < utcToBusinessDate(replaced.validFrom) ||
          (replaced.validTo && replaced.validTo < businessDateToUtc(validFrom))
        )
          throw new DomainError('PAYMENT_TERMS_EXIST');
        if (!sameScope(replaced, scope))
          await this.end(toView(replaced), endsOn, fields.reason);
      }
      if (assignmentId)
        await this.assertAssignment(
          employeeId,
          assignmentId,
          fields,
          validFrom,
        );
      await this.assertScope(employeeId, fields, validFrom);
      const data = await this.toData(fields, tiers);

      const terms = (await findTerms(db, employeeId, scope)).map(toView);
      const { interrupted, validTo } = startPeriod(terms, validFrom);
      if (interrupted)
        await this.end(interrupted.period, interrupted.endsOn, fields.reason);

      const created = toView(
        await db.paymentTerm.create({
          data: {
            employeeId,
            ...scope,
            ...data,
            validFrom: businessDateToUtc(validFrom),
            validTo: validTo ? businessDateToUtc(validTo) : null,
            createdById: userId,
            tiers: { create: tiers.map((tier) => ({ ...tier })) },
          },
          select: SELECT,
        }),
      );
      await this.recordChange(null, created, fields.reason);
      await this.payroll.ofEmployee({
        source: 'PAYMENT_TERM',
        sourceId: created.id,
        employeeId,
      });
      // Индивидуальную ставку к своему назначению привязывает карточка команды
      const projectRates = assignmentId
        ? { filled: 0, missing: 0 }
        : await this.hook.created(access, {
            id: created.id,
            employeeId,
            scheme: fields.scheme,
            reason: fields.reason,
          });
      return { ...created, projectRates };
    });
  }

  private async end(before: TermView, endsOn: BusinessDate, reason: string) {
    const after = toView(
      await this.txHost.tx.paymentTerm.update({
        where: { id: before.id },
        data: { validTo: businessDateToUtc(endsOn), version: { increment: 1 } },
        select: SELECT,
      }),
    );
    await this.recordChange(before, after, reason);
    return after;
  }

  /**
   * Индивидуальные условия — только действующему назначению этого сотрудника и с даты
   * в его пределах; область у них не задаётся: они уже относятся к одному проекту.
   * Блокировка FOR SHARE не даёт закрыть назначение, пока условия сохраняются.
   */
  private async assertAssignment(
    employeeId: string,
    assignmentId: string,
    fields: PaymentTermFields,
    validFrom: BusinessDate,
  ) {
    const [row] = await this.txHost.tx.$queryRaw<
      {
        valid_from: Date;
        valid_to: Date | null;
        end_reason: string | null;
        project_id: string | null;
      }[]
    >`SELECT valid_from, valid_to, end_reason, project_id FROM project_assignments
      WHERE id = ${assignmentId}::uuid AND employee_id = ${employeeId}::uuid
      FOR SHARE`;
    const day = businessDateToUtc(validFrom);
    if (
      !row ||
      row.end_reason !== null ||
      // Комиссию получает менеджер продаж, а не участник команды
      fields.scheme === 'COMMISSION' ||
      day < row.valid_from ||
      (row.valid_to !== null && day > row.valid_to) ||
      fields.specializationId ||
      fields.directionId
    )
      throw new DomainError('PAYMENT_TERMS_ASSIGNMENT_INVALID');
    if (
      row.project_id &&
      (await this.txHost.tx.project.count({
        where: { id: row.project_id, direction: { adwavePay: true } },
      }))
    )
      throw new DomainError('ADWAVE_TERMS_ONLY');
  }

  private async assertScope(
    employeeId: string,
    fields: PaymentTermFields,
    validFrom: BusinessDate,
  ) {
    const db = this.txHost.tx;
    const variable =
      fields.scheme !== 'FIXED' && fields.scheme !== 'FIXED_PLUS_PER_PROJECT';
    if (!variable && (fields.specializationId || fields.directionId))
      throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
    await assertSelectable(db.specialization, 'SPECIALIZATION_NOT_AVAILABLE', [
      fields.specializationId,
    ]);
    await assertSelectable(db.direction, 'DIRECTION_NOT_AVAILABLE', [
      fields.directionId,
    ]);
    await assertSelectable(db.workUnit, 'WORK_UNIT_NOT_AVAILABLE', [
      fields.workUnitId,
    ]);
    const employee = await db.employee.findUnique({
      where: { id: employeeId },
      select: {
        isActive: true,
        isProjectPerformer: true,
        directions: {
          select: {
            directionId: true,
            direction: { select: { adwavePay: true } },
          },
        },
        specializations: { select: { specializationId: true } },
      },
    });
    // Обычные условия читает только расчёт Production: в AdWave — свои (ТЗ 2.1)
    const own = employee?.directions ?? [];
    const adwave = own.filter(({ direction }) => direction.adwavePay);
    if (
      (own.length > 0 && adwave.length === own.length) ||
      adwave.some(({ directionId }) => directionId === fields.directionId)
    )
      throw new DomainError('ADWAVE_TERMS_ONLY');
    if (
      !employee?.isActive ||
      // Комиссию платят и тем, кто сам на проектах не работает
      (variable &&
        fields.scheme !== 'COMMISSION' &&
        !employee.isProjectPerformer) ||
      (fields.specializationId &&
        !employee.specializations.some(
          ({ specializationId }) =>
            specializationId === fields.specializationId,
        )) ||
      (fields.directionId &&
        !employee.directions.some(
          ({ directionId }) => directionId === fields.directionId,
        ))
    )
      throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
    if (fields.specializationId && fields.directionId) {
      const incompatible = await db.specialization.count({
        where: {
          id: fields.specializationId,
          directions: { some: {} },
          NOT: {
            directions: { some: { directionId: fields.directionId } },
          },
        },
      });
      if (incompatible) throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
    }
    if (fields.baseRateCardId) {
      const source = await db.roleRateCard.findUnique({
        where: { id: fields.baseRateCardId },
        select: {
          scheme: true,
          validFrom: true,
          validTo: true,
          isActive: true,
          specializationId: true,
          directionId: true,
          workUnitId: true,
        },
      });
      if (
        !source ||
        !source.isActive ||
        source.scheme !== fields.scheme ||
        source.workUnitId !== fields.workUnitId ||
        (source.specializationId &&
          !employee.specializations.some(
            ({ specializationId }) =>
              specializationId === source.specializationId,
          )) ||
        (source.directionId &&
          !employee.directions.some(
            ({ directionId }) => directionId === source.directionId,
          )) ||
        (fields.specializationId &&
          source.specializationId !== fields.specializationId) ||
        (fields.directionId &&
          source.directionId &&
          source.directionId !== fields.directionId) ||
        businessDateToUtc(validFrom) < source.validFrom ||
        (source.validTo && businessDateToUtc(validFrom) > source.validTo)
      )
        throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
    }
  }

  private async toData(
    fields: PaymentTermFields,
    tiers: readonly PaymentTermTierInput[],
  ) {
    assertSchemeFields(fields, tiers);
    const rules = resolvePayRules(fields.scheme, fields);
    if (!rules) throw new DomainError('PAYMENT_TERMS_FIELDS_INVALID');
    const db = this.txHost.tx;
    const byDuration = fields.tierBasis === 'ITEM_DURATION';
    if (byDuration) await assertTracksDuration(db, fields.workUnitId ?? null);
    // У длительности единица одна — секунды, поэтому единицы диапазона нет
    const tierUnitId =
      tiers.length && !byDuration
        ? (fields.tierUnitId ?? fields.workUnitId ?? null)
        : null;
    if (tierUnitId) {
      await assertSelectable(db.workUnit, 'WORK_UNIT_NOT_AVAILABLE', [
        tierUnitId,
      ]);
      await assertWorkQuantities(
        db,
        tiers.flatMap((tier) => [
          { workUnitId: tierUnitId, volume: tier.fromVolume },
          { workUnitId: tierUnitId, volume: tier.toVolume },
        ]),
      );
    }
    return {
      ...rules,
      baseRateCardId: fields.baseRateCardId ?? null,
      plannedProjectsPerPerson: fields.plannedProjectsPerPerson ?? null,
      reason: fields.reason,
      tierUnitId,
      tierBasis: fields.tierBasis ?? 'VOLUME',
      scheme: fields.scheme,
      fixedAmount: fields.fixedAmount ?? null,
      perProjectAmount: fields.perProjectAmount ?? null,
      unitRate: fields.unitRate ?? null,
      workUnitId: fields.workUnitId ?? null,
      currency: fields.currency ?? BASE_CURRENCY,
      comment: fields.comment ?? null,
    };
  }

  private recordChange(
    before: TermView | null,
    after: TermView,
    reason: string,
  ) {
    return this.audit.recordChange({
      entityType: 'PaymentTerm',
      entityId: after.id,
      before: before && withoutAuthorName(before),
      after: withoutAuthorName(after),
      reason,
    });
  }
}

function toView({ createdBy, ...term }: TermRecord) {
  return {
    ...term,
    createdByName: createdBy?.fullName ?? null,
    fixedAmount: term.fixedAmount?.toFixed(2) ?? null,
    perProjectAmount: term.perProjectAmount?.toFixed(2) ?? null,
    unitRate: term.unitRate?.toFixed(2) ?? null,
    commissionPercent: term.commissionPercent?.toFixed() ?? null,
    tiers: term.tiers.map((tier) => ({
      ...tier,
      fromVolume: tier.fromVolume.toFixed(3),
      toVolume: tier.toVolume?.toFixed(3) ?? null,
      rate: tier.rate.toFixed(2),
    })),
    validFrom: utcToBusinessDate(term.validFrom),
    validTo: term.validTo && utcToBusinessDate(term.validTo),
  };
}

type TermView = ReturnType<typeof toView>;

/** Правила оплаты и основание диапазонов, которых нет в запросе, остаются прежними. */
function continued<T extends Omit<PaymentTermFields, 'reason'>>(
  before: TermRecord,
  fields: T,
): T {
  return {
    ...fields,
    ...continuePayRules(
      {
        ...before,
        commissionPercent: before.commissionPercent?.toFixed() ?? null,
      },
      fields.scheme,
      fields,
    ),
    tierBasis:
      fields.tierBasis ?? (fields.tiers?.length ? before.tierBasis : undefined),
  };
}

/** В журнале автор — только createdById (§12.4). */
function withoutAuthorName(view: TermView) {
  const state: Partial<TermView> = { ...view };
  delete state.createdByName;
  return state;
}
