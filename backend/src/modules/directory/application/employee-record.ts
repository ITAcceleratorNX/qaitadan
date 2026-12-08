import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import type { DatabaseClient } from '../../../platform/records';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import { isEmployeeInScope } from './employee-access';

const PERSON = { select: { id: true, fullName: true } } as const;

export const EMPLOYEE_SELECT = {
  id: true,
  fullName: true,
  category: true,
  isProjectPerformer: true,
  isOrganization: true,
  position: true,
  email: true,
  phone: true,
  notes: true,
  consentGivenOn: true,
  consentBasis: true,
  consentDocumentRef: true,
  isActive: true,
  anonymizedAt: true,
  managerUserId: true,
  managerUser: PERSON,
  user: PERSON,
  // Порядок важен и для журнала: иначе перестановка выглядела бы как изменение
  specializations: {
    select: {
      level: true,
      specialization: { select: { id: true, name: true } },
    },
    orderBy: { specialization: { name: 'asc' } },
  },
  directions: {
    select: {
      direction: { select: { id: true, code: true, name: true, color: true } },
    },
    orderBy: { direction: { code: 'asc' } },
  },
  version: true,
  createdAt: true,
  updatedAt: true,
} as const;

const findEmployee = (db: DatabaseClient, id: string) =>
  db.employee.findUnique({ where: { id }, select: EMPLOYEE_SELECT });

export type EmployeeRecord = NonNullable<
  Awaited<ReturnType<typeof findEmployee>>
>;

export async function loadEmployee(
  db: DatabaseClient,
  id: string,
): Promise<EmployeeRecord> {
  const employee = await findEmployee(db, id);
  if (!employee) throw new DomainError('NOT_FOUND');
  return employee;
}

/** Обезличенную карточку нельзя менять: в неё не должны снова попасть персональные данные. */
export async function loadEditableEmployee(
  db: DatabaseClient,
  id: string,
): Promise<EmployeeRecord> {
  const employee = await loadEmployee(db, id);
  if (employee.anonymizedAt) throw new DomainError('EMPLOYEE_ANONYMIZED');
  return employee;
}

function toConsent(employee: EmployeeRecord) {
  const { consentGivenOn, consentBasis, consentDocumentRef } = employee;
  return (
    consentGivenOn &&
    consentBasis && {
      givenOn: utcToBusinessDate(consentGivenOn),
      basis: consentBasis,
      documentRef: consentDocumentRef,
    }
  );
}

/**
 * Поля зависят от прав на этого сотрудника: контакты, а также служебные сведения — заметки,
 * отметка о согласии и учётная запись (§6.2). Скрытое поле — null. Условия оплаты — отдельный
 * раздел. У ответственного менеджера видно только имя.
 */
export function toEmployeeView(
  access: AccessContext,
  employee: EmployeeRecord,
  projectContacts = false,
) {
  const showContacts =
    projectContacts ||
    isEmployeeInScope(access, P.EMPLOYEES_CONTACTS_READ, employee);
  const showNotes = isEmployeeInScope(access, P.EMPLOYEES_NOTES_READ, employee);
  return {
    id: employee.id,
    fullName: employee.fullName,
    category: employee.category,
    isProjectPerformer: employee.isProjectPerformer,
    isOrganization: employee.isOrganization,
    position: employee.position,
    email: showContacts ? employee.email : null,
    phone: showContacts ? employee.phone : null,
    notes: showNotes ? employee.notes : null,
    consent: showNotes ? toConsent(employee) : null,
    account: showNotes ? employee.user : null,
    managerUser: employee.managerUser,
    specializations: employee.specializations.map(
      ({ specialization, level }) => ({
        ...specialization,
        level,
      }),
    ),
    directions: employee.directions.map(({ direction }) => direction),
    isActive: employee.isActive,
    anonymizedAt: employee.anonymizedAt,
    version: employee.version,
    createdAt: employee.createdAt,
    updatedAt: employee.updatedAt,
  };
}

/** Персональные данные в журнале: обезличивание стирает их значения. */
export const PERSONAL_AUDIT_FIELDS = [
  'fullName',
  'email',
  'phone',
  'notes',
  'consentDocumentRef',
] as const satisfies readonly (keyof ReturnType<typeof toEmployeeAudit>)[];

/**
 * Состояние для журнала. Новое поле с персональными данными добавьте и в
 * PERSONAL_AUDIT_FIELDS. Связи с учётной записью здесь нет: она меняет доступ и пишется
 * в журнал доступов (EmployeeAccountsService).
 */
export function toEmployeeAudit(employee: EmployeeRecord) {
  return {
    fullName: employee.fullName,
    category: employee.category,
    isProjectPerformer: employee.isProjectPerformer,
    isOrganization: employee.isOrganization,
    position: employee.position,
    email: employee.email,
    phone: employee.phone,
    notes: employee.notes,
    consentGivenOn:
      employee.consentGivenOn && utcToBusinessDate(employee.consentGivenOn),
    consentBasis: employee.consentBasis,
    consentDocumentRef: employee.consentDocumentRef,
    managerUserId: employee.managerUserId,
    specializations: employee.specializations.map(
      ({ specialization, level }) => ({
        id: specialization.id,
        name: specialization.name,
        level,
      }),
    ),
    directions: employee.directions.map(({ direction }) => direction.code),
    isActive: employee.isActive,
  };
}
