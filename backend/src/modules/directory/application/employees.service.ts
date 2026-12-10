import { projectContactIds } from './employee-project-contacts';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { EmployeeAccountHook } from './employee-account-hook';
import { UsersService } from '../../../access/users';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { pageWindow, toPage } from '../../../platform/http/page';
import { assertSelectable, claimVersion } from '../../../platform/records';
import {
  type BusinessDate,
  businessDateToUtc,
} from '../../../platform/time/business-date';
import type { EnumCode } from '../domain/enum-labels';
import { employeesWhere, type EmployeeFilter } from './employee-query';
import {
  employeeQualificationData,
  type EmployeeSpecializationInput,
} from './employee-qualification';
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
  readonly isProjectPerformer?: boolean;
  /** Подрядчик-организация: только внешний исполнитель. */
  readonly isOrganization?: boolean;
  readonly position?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly notes?: string | null;
  /** Ответственный менеджер. Если он тимлид, сотрудник входит в его команду. */
  readonly managerUserId?: string | null;
  /** Названия; недостающие создаются. */
  readonly specializations?: readonly (string | EmployeeSpecializationInput)[];
  /** Где сотрудник работает. Доступа не даёт. */
  readonly directionIds?: readonly string[];
  readonly consent?: EmployeeConsent | null;
}

export type { EmployeeFilter } from './employee-query';

/** Карточки сотрудников и внешних исполнителей. Учётную запись карточка не создаёт. */
@Injectable()
export class EmployeesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly specializations: SpecializationsService,
    private readonly users: UsersService,
    private readonly accountHook: EmployeeAccountHook,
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
      const { managerUserId, ...employeeData } = data;
      const created = await this.txHost.tx.employee.create({
        data: {
          ...employeeData,
          ...(managerUserId && {
            managerUser: { connect: { id: managerUserId } },
          }),
          ...(specializations !== undefined && {
            specializations: { create: specializations },
          }),
          ...(directions !== undefined && {
            directions: { create: directions },
          }),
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
    // Возвращённая карточка с учётной записью снова может вести задачи (ADR-28 D8)
    return this.txHost.withTransaction(async () => {
      let userId: string | undefined;
      const view = await this.restore(access, id, (before) => {
        userId = before.user?.id;
      });
      if (userId) await this.accountHook.linked(userId);
      return view;
    });
  }

  private restore(
    access: AccessContext,
    id: string,
    seen: (before: { user: { id: string } | null }) => void,
  ) {
    const isActive = true;
    return this.change(access, id, undefined, async (before) => {
      seen(before);
      if (before.isProjectPerformer)
        await employeeQualificationData({
          db: this.txHost.tx,
          specializations: this.specializations,
          before,
          directionIds: before.directions.map(({ direction }) => direction.id),
          isProjectPerformer: true,
          isActive: true,
          checkAssignments: true,
        });
      return { isActive };
    });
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
        await this.users.revokeForEmployeeArchive(access, before.user.id);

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
    const employeeDirectionIds =
      directionIds ??
      before?.directions.map(({ direction }) => direction.id) ??
      [];
    const projectPerformer =
      fields.isProjectPerformer ?? before?.isProjectPerformer ?? true;
    const active = before?.isActive ?? true;
    const qualification = await employeeQualificationData({
      db,
      specializations: this.specializations,
      before,
      input: specializations,
      directionIds: employeeDirectionIds,
      isProjectPerformer: projectPerformer,
      isActive: active,
      checkAssignments:
        specializations !== undefined ||
        directionIds !== undefined ||
        fields.isProjectPerformer !== undefined,
    });
    return {
      ...fields,
      isProjectPerformer: projectPerformer,
      ...toConsentData(consent),
      specializations: qualification.specializations,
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

function toConsentData(consent: EmployeeConsent | null | undefined) {
  if (consent === undefined) return {};
  return {
    consentGivenOn: consent && businessDateToUtc(consent.givenOn),
    consentBasis: consent && consent.basis,
    consentDocumentRef: consent && (consent.documentRef ?? null),
  };
}
