import { projectContactIds } from './employee-project-contacts';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { UsersService } from '../../../access/users';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import type { StatusListQueryDto } from '../../../platform/http/list-query.dto';
import {
  type PageRequest,
  activeFilter,
  pageWindow,
  searchFilter,
  toPage,
} from '../../../platform/http/page';
import { assertSelectable, claimVersion } from '../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
} from '../../../platform/time/business-date';
import type { EnumCode } from '../domain/enum-labels';
import { employeesInScope } from './employee-access';
import {
  EMPLOYEE_SELECT,
  type EmployeeRecord,
  loadEditableEmployee,
  loadEmployee,
  toEmployeeAudit,
  toEmployeeView,
} from './employee-record';
import { SpecializationsService } from './specializations.service';

/** Отметка о согласии: само согласие — в договоре (§12.4). */
export interface EmployeeConsent {
  readonly givenOn: BusinessDate;
  readonly basis: EnumCode<'employeeConsentBasis'>;
  readonly documentRef?: string | null;
}

/** undefined — не менять, null — очистить. */
export interface EmployeeFields {
  readonly fullName: string;
  readonly category: EnumCode<'employeeCategory'>;
  /** Подрядчик-организация: только внешний исполнитель. */
  readonly isOrganization?: boolean;
  readonly position?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly notes?: string | null;
  /** Ответственный менеджер. Если он тимлид, сотрудник входит в его команду. */
  readonly managerUserId?: string | null;
  /** Названия; недостающие создаются. */
  readonly specializations: readonly string[];
  /** Где сотрудник работает. Доступа не даёт. */
  readonly directionIds?: readonly string[];
  readonly consent?: EmployeeConsent | null;
}

export interface EmployeeFilter extends PageRequest, StatusListQueryDto {
  readonly category?: EnumCode<'employeeCategory'>;
  readonly directionId?: string;
  readonly managerUserId?: string;
}

/** Карточки сотрудников и внешних исполнителей. Учётную запись карточка не создаёт. */
@Injectable()
export class EmployeesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly specializations: SpecializationsService,
    private readonly users: UsersService,
  ) {}

  async findAll(access: AccessContext, filter: EmployeeFilter) {
    const where = employeesWhere(access, filter);
    const { employee } = this.txHost.tx;
    const [items, total] = await Promise.all([
      employee.findMany({
        where,
        select: EMPLOYEE_SELECT,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      employee.count({ where }),
    ]);
    const shared = await projectContactIds(
      this.txHost.tx,
      access,
      items.map((i) => i.id),
    );
    return toPage(
      items.map((item) => toEmployeeView(access, item, shared.has(item.id))),
      total,
      filter,
    );
  }

  async findOne(access: AccessContext, id: string) {
    const row = await loadEmployee(this.txHost.tx, id);
    const shared = await projectContactIds(this.txHost.tx, access, [id]);
    return toEmployeeView(access, row, shared.has(id));
  }

  create(access: AccessContext, fields: EmployeeFields) {
    return this.txHost.withTransaction(async () => {
      const { specializations, directions, ...data } =
        await this.toData(fields);
      const created = await this.txHost.tx.employee.create({
        data: {
          ...data,
          specializations: { create: specializations },
          directions: { create: directions },
        },
        select: EMPLOYEE_SELECT,
      });
      await this.recordChange(null, created);
      return toEmployeeView(access, created);
    });
  }

  update(
    access: AccessContext,
    id: string,
    { version, ...fields }: Partial<EmployeeFields> & { version: number },
  ) {
    return this.change(access, id, version, async (before) => {
      const { specializations, directions, ...data } = await this.toData(
        fields,
        before,
      );
      return {
        ...data,
        specializations: specializations && {
          deleteMany: {},
          create: specializations,
        },
        directions: directions && { deleteMany: {}, create: directions },
      };
    });
  }

  setActive(access: AccessContext, id: string, isActive: boolean) {
    if (!isActive) return this.archive(access, id);
    return this.change(access, id, undefined, () => ({ isActive }));
  }

  private archive(access: AccessContext, id: string) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await claimVersion(db.employee, id);
      const before = await loadEditableEmployee(db, id);
      const assignments = await db.projectAssignment.count({
        where: { employeeId: id, endReason: null },
      });
      if (assignments) throw new DomainError('EMPLOYEE_HAS_ASSIGNMENTS');

      // Keep employee archive and access revocation atomic. AccountChanges applies
      // the normal account-level policy and invalidates active sessions.
      if (before.user)
        await this.users.setActive(access, before.user.id, false);

      if (!before.isActive) return toEmployeeView(access, before);
      const after = await db.employee.update({
        where: { id },
        data: { isActive: false },
        select: EMPLOYEE_SELECT,
      });
      await this.recordChange(before, after);
      return toEmployeeView(access, after);
    });
  }

  private change<T extends object>(
    access: AccessContext,
    id: string,
    version: number | undefined,
    getData: (before: EmployeeRecord) => T | Promise<T>,
  ) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await claimVersion(db.employee, id, version);
      const before = await loadEditableEmployee(db, id);
      const after = await db.employee.update({
        where: { id },
        data: await getData(before),
        select: EMPLOYEE_SELECT,
      });
      await this.recordChange(before, after);
      return toEmployeeView(access, after);
    });
  }

  /** Проверяет ссылки и переводит поля в формат БД. */
  private async toData<T extends Partial<EmployeeFields>>(
    { specializations, directionIds, consent, ...fields }: T,
    before?: EmployeeRecord,
  ) {
    const db = this.txHost.tx;
    await assertSelectable(
      db.user,
      'USER_NOT_AVAILABLE',
      [fields.managerUserId],
      [before?.managerUserId],
    );
    await assertSelectable(
      db.direction,
      'DIRECTION_NOT_AVAILABLE',
      directionIds ?? [],
      before?.directions.map(({ direction }) => direction.id),
    );
    const specializationIds =
      specializations &&
      (await this.specializations.findOrCreate(specializations));
    await assertSelectable(
      db.specialization,
      'SPECIALIZATION_NOT_AVAILABLE',
      specializationIds ?? [],
      before?.specializations.map(({ specialization }) => specialization.id),
    );
    return {
      ...fields,
      ...toConsentData(consent),
      specializations: specializationIds?.map((specializationId) => ({
        specializationId,
      })),
      directions: directionIds?.map((directionId) => ({ directionId })),
    };
  }

  private recordChange(before: EmployeeRecord | null, after: EmployeeRecord) {
    return this.audit.recordChange({
      entityType: 'Employee',
      entityId: after.id,
      before: before && toEmployeeAudit(before),
      after: toEmployeeAudit(after),
    });
  }
}

function employeesWhere(access: AccessContext, filter: EmployeeFilter) {
  const { q, status, category, directionId, managerUserId } = filter;
  const matches = searchFilter(q);
  return {
    isActive: activeFilter(status),
    category,
    managerUserId,
    AND: [
      matches
        ? {
            OR: [
              { fullName: matches },
              { position: matches },
              // Скрытый email нельзя подобрать поиском (ТЗ №2, Т10)
              {
                AND: [
                  { email: matches },
                  employeesInScope(access, P.EMPLOYEES_CONTACTS_READ),
                ],
              },
            ],
          }
        : {},
      // Сотрудник без направлений подходит каждому, как общая услуга
      directionId
        ? {
            OR: [
              { directions: { some: { directionId } } },
              { directions: { none: {} } },
            ],
          }
        : {},
    ],
  };
}

function toConsentData(consent: EmployeeConsent | null | undefined) {
  if (consent === undefined) return {};
  return {
    consentGivenOn: consent && businessDateToUtc(consent.givenOn),
    consentBasis: consent && consent.basis,
    consentDocumentRef: consent && (consent.documentRef ?? null),
  };
}
