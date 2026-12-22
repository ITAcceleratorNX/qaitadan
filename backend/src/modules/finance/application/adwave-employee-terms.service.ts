import { Injectable } from '@nestjs/common';
import { AdwavePayrollChanges } from './adwave-payroll-changes';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import type { DatabaseClient } from '../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { EmployeesFacade } from '../../directory';
import {
  inComponentOrder,
  ADWAVE_ROLES,
  type AdwaveGrade,
  type AdwaveRole,
  type Component,
} from '../domain/adwave-scheme';
import {
  COPYWRITER_PERCENT,
  overrides,
  termCodes,
  validateTerms,
} from '../domain/adwave-terms';
import {
  SCHEME_INCLUDE,
  adwaveDirection,
  presentScheme,
  presentValues,
} from './adwave-schemes.service';

export const TERM_INCLUDE = {
  role: { select: { code: true, name: true } },
  scheme: { select: { id: true, name: true, validFrom: true } },
  creator: { select: { fullName: true } },
  values: { orderBy: { code: 'asc' } },
} as const;
export const loadTerm = (db: DatabaseClient, id: string) =>
  db.adwaveEmployeeTerm.findUniqueOrThrow({
    where: { id },
    include: TERM_INCLUDE,
  });
export type TermRow = Awaited<ReturnType<typeof loadTerm>>;

export interface TermInput {
  readonly roleCode: AdwaveRole;
  readonly grade?: AdwaveGrade | null;
  readonly validFrom: BusinessDate;
  readonly schemeId?: string | null;
  /** Плановое число проектов тимлида: база доли оклада в экономике проекта (ТЗ 2.6) */
  readonly plannedProjects?: number | null;
  readonly reason: string;
  readonly values: readonly Component[];
}

const roleOf = (code: string): AdwaveRole =>
  ADWAVE_ROLES.find((role) => role === code) ??
  (() => {
    throw new DomainError('ADWAVE_TERMS_INVALID', { field: 'roleCode' });
  })();

export function presentTerm(row: TermRow, newerSchemeId: string | null = null) {
  return {
    id: row.id,
    version: row.version,
    employeeId: row.employeeId,
    roleCode: roleOf(row.role.code),
    roleName: row.role.name,
    grade: row.grade,
    validFrom: utcToBusinessDate(row.validFrom),
    validTo: row.validTo && utcToBusinessDate(row.validTo),
    schemeId: row.schemeId,
    schemeName: row.scheme?.name ?? null,
    plannedProjects: row.plannedProjects,
    newerSchemeId,
    previousId: row.previousId,
    reason: row.reason,
    createdByName: row.creator.fullName,
    createdAt: row.createdAt.toISOString(),
    values: inComponentOrder(row.values).map((v) => ({
      code: v.code,
      state: v.state,
      serviceId: v.serviceId,
      overridden: v.overridden,
      ...presentValues(v),
    })),
  };
}

const activeOn = (day: Date) => ({
  validFrom: { lte: day },
  OR: [{ validTo: null }, { validTo: { gt: day } }],
});

/** Опубликованная версия шаблона роли (и грейда таргетолога), действующая на дату. */
export async function schemeOn(
  db: DatabaseClient,
  directionId: string,
  projectRoleId: string,
  grade: AdwaveGrade | null,
  date: BusinessDate,
) {
  const rows = await db.adwavePayScheme.findMany({
    where: {
      directionId,
      projectRoleId,
      grade,
      status: 'PUBLISHED',
      ...activeOn(businessDateToUtc(date)),
    },
    include: SCHEME_INCLUDE,
  });
  return rows.length === 1 && rows[0] ? rows[0] : null;
}

/**
 * Индивидуальные условия AdWave (ТЗ 2.1 §4): CRM предлагает шаблон роли и грейда на дату,
 * пользователь проверяет значения и явно сохраняет версию. Версия не переписывается:
 * новая закрывает прежнюю в день своего начала. Публикация шаблона условия не меняет.
 */
@Injectable()
export class AdwaveEmployeeTermsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly employees: EmployeesFacade,
    private readonly audit: AuditWriter,
    private readonly changes: AdwavePayrollChanges,
  ) {}

  async list(access: AccessContext, employeeId: string) {
    await this.employees.assertInScope(access, P.COMPENSATION_READ, employeeId);
    const db = this.txHost.tx;
    const direction = await adwaveDirection(db);
    const rows = await db.adwaveEmployeeTerm.findMany({
      where: { employeeId, directionId: direction.id },
      include: TERM_INCLUDE,
      orderBy: [{ projectRoleId: 'asc' }, { validFrom: 'desc' }],
    });
    const result = [];
    for (const row of rows)
      result.push(presentTerm(row, await this.newer(db, row)));
    return result;
  }

  /** Предложение для формы: шаблон на дату. Копирайтеру процент не подставляется. */
  async proposal(
    access: AccessContext,
    employeeId: string,
    query: {
      roleCode: AdwaveRole;
      grade?: AdwaveGrade | null;
      date: BusinessDate;
    },
  ) {
    await this.employees.assertInScope(access, P.COMPENSATION_READ, employeeId);
    const db = this.txHost.tx;
    const direction = await adwaveDirection(db);
    const role = await this.role(db, query.roleCode);
    const grade =
      query.roleCode === 'TARGETOLOGIST' ? (query.grade ?? null) : null;
    if (query.roleCode === 'TARGETOLOGIST' && !grade)
      throw new DomainError('ADWAVE_TERMS_INVALID', { field: 'grade' });
    const scheme = await schemeOn(db, direction.id, role.id, grade, query.date);
    const template = scheme ? presentScheme(scheme) : null;
    const values: Component[] = termCodes(query.roleCode).map(
      (code) =>
        template?.components.find((c) => c.code === code) ?? {
          code,
          state: 'NEEDS_CLARIFICATION',
          amount: null,
          percent: null,
          serviceId: null,
        },
    );
    return {
      roleCode: query.roleCode,
      grade,
      date: query.date,
      scheme: template,
      values,
      source: template ? 'TEMPLATE' : 'NONE',
    };
  }

  save(access: AccessContext, employeeId: string, input: TermInput) {
    return this.txHost.withTransaction(async () => {
      await this.employees.assertInScope(
        access,
        P.COMPENSATION_WRITE,
        employeeId,
      );
      const db = this.txHost.tx;
      const direction = await adwaveDirection(db);
      // До блокировки сотрудника: расчёт под этой блокировкой ссылается на сотрудников
      await this.changes.lock(direction.id);
      await this.employees.assertEditable(employeeId);
      if (!direction.isActive)
        throw new DomainError('ADWAVE_DIRECTION_UNAVAILABLE');
      const works = await db.employeeDirection.count({
        where: { employeeId, directionId: direction.id },
      });
      if (!works)
        throw new DomainError('ADWAVE_TERMS_INVALID', { field: 'employeeId' });
      const grade = input.grade ?? null;
      validateTerms({ ...input, grade });
      if (input.plannedProjects != null && input.roleCode !== 'TEAM_LEAD')
        throw new DomainError('ADWAVE_TERMS_INVALID', {
          field: 'plannedProjects',
        });
      const role = await this.role(db, input.roleCode);
      let template: Component[] | null = null;
      if (input.schemeId) {
        const scheme = await db.adwavePayScheme.findFirst({
          where: {
            id: input.schemeId,
            directionId: direction.id,
            projectRoleId: role.id,
            grade,
            status: 'PUBLISHED',
            ...activeOn(businessDateToUtc(input.validFrom)),
          },
          include: SCHEME_INCLUDE,
        });
        if (!scheme)
          throw new DomainError('ADWAVE_TERMS_INVALID', { field: 'schemeId' });
        template = presentScheme(scheme).components;
      }
      for (const row of input.values)
        if (row.serviceId)
          await this.assertService(db, row.serviceId, direction.id);
      // Версии одной области сотрудника меняются по очереди
      await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${employeeId + ':' + role.id}, 0))`;
      const scope = {
        employeeId,
        directionId: direction.id,
        projectRoleId: role.id,
      };
      const from = businessDateToUtc(input.validFrom);
      const versions = await db.adwaveEmployeeTerm.findMany({
        where: scope,
        include: TERM_INCLUDE,
        orderBy: { validFrom: 'asc' },
      });
      if (versions.some((v) => v.validFrom.getTime() === from.getTime()))
        throw new DomainError('ADWAVE_TERMS_PERIOD_CONFLICT', {
          field: 'validFrom',
        });
      const interrupted = versions.find(
        (v) => v.validFrom < from && (!v.validTo || v.validTo > from),
      );
      const next = versions.find((v) => v.validFrom > from);
      if (interrupted) {
        const closed = await db.adwaveEmployeeTerm.update({
          where: { id: interrupted.id },
          data: { validTo: from, version: { increment: 1 } },
          include: TERM_INCLUDE,
        });
        await this.record(interrupted, closed, input.reason);
      }
      const flags = overrides(input.values, template);
      const created = await db.adwaveEmployeeTerm.create({
        data: {
          ...scope,
          grade,
          validFrom: from,
          validTo: next?.validFrom ?? null,
          schemeId: input.schemeId ?? null,
          plannedProjects: input.plannedProjects ?? null,
          previousId: interrupted?.id ?? null,
          reason: input.reason,
          createdById: access.userId,
          values: {
            create: input.values.map((v) => ({
              code: v.code,
              state: v.state,
              amount: v.amount ?? null,
              percent: v.percent ?? null,
              serviceId: v.serviceId ?? null,
              overridden: flags.get(v.code) ?? true,
            })),
          },
        },
        include: TERM_INCLUDE,
      });
      await this.record(null, created, input.reason);
      await this.changes.detect(direction.id, {
        type: 'TERMS',
        id: created.id,
        versionAfter: created.version,
      });
      return presentTerm(created, await this.newer(db, created));
    });
  }

  /** Более новая опубликованная версия шаблона, чем та, из которой взяты условия. */
  private async newer(db: DatabaseClient, row: TermRow) {
    if (!row.scheme) return null;
    const found = await db.adwavePayScheme.findFirst({
      where: {
        directionId: row.directionId,
        projectRoleId: row.projectRoleId,
        grade: row.grade,
        status: 'PUBLISHED',
        validFrom: { gt: row.scheme.validFrom },
      },
      orderBy: { validFrom: 'asc' },
      select: { id: true },
    });
    return found?.id ?? null;
  }

  private async role(db: DatabaseClient, code: AdwaveRole) {
    const role = await db.projectRole.findFirst({
      where: { code, isActive: true },
      select: { id: true },
    });
    if (!role)
      throw new DomainError('ADWAVE_TERMS_INVALID', { field: 'roleCode' });
    return role;
  }

  private async assertService(
    db: DatabaseClient,
    serviceId: string,
    directionId: string,
  ) {
    const found = await db.service.count({
      where: {
        id: serviceId,
        isActive: true,
        OR: [{ directionId }, { directionId: null }],
      },
    });
    if (!found)
      throw new DomainError('ADWAVE_TERMS_INVALID', {
        field: 'values.TIKTOK.serviceId',
      });
  }

  private record(before: TermRow | null, after: TermRow, reason: string) {
    // В журнале — значения и связи, без имени сотрудника (§12.4)
    const state = (r: TermRow) => ({
      employeeId: r.employeeId,
      projectRoleId: r.projectRoleId,
      grade: r.grade,
      validFrom: utcToBusinessDate(r.validFrom),
      validTo: r.validTo && utcToBusinessDate(r.validTo),
      schemeId: r.schemeId,
      version: r.version,
      values: inComponentOrder(r.values).map((v) => ({
        code: v.code,
        state: v.state,
        overridden: v.overridden,
        ...presentValues(v),
      })),
    });
    return this.audit.recordChange({
      entityType: 'AdwaveEmployeeTerm',
      entityId: after.id,
      before: before && state(before),
      after: state(after),
      reason,
    });
  }
}

export { COPYWRITER_PERCENT };
