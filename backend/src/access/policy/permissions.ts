/**
 * Каталог разрешений (§6.1 плана, ADR-7). Что можно выдать роли — access-catalog.ts, права
 * системных ролей — system-roles.ts, остальных ролей — таблица role_grants.
 * Права разных ресурсов не пересекаются: deal.finance.read не даёт project.finance.read.
 *
 * На полную карточку и на её часть — разные разрешения (ТЗ №2, §3): иначе при совмещении
 * ролей поля одной роли открылись бы на записях другой. Маршрут требует самое узкое из них,
 * остальные поля добавляются для каждой записи отдельно: AccessContext.allows().
 */
export const P = {
  /** Карточка сделки и её КП целиком. У кого она есть, у того есть и deal.amount.read. */
  CLIENT_MINIMAL_READ: 'client.minimal.read',
  CLIENT_REQUISITES_READ: 'client.requisites.read',
  CLIENT_READ: 'client.read',
  CLIENT_WRITE: 'client.write',
  DEAL_READ: 'deal.read',
  /** Только сумма сделки и связь с договором. */
  DEAL_AMOUNT_READ: 'deal.amount.read',
  /** Себестоимость и маржа сделки. */
  DEAL_FINANCE_READ: 'deal.finance.read',
  /** Ответственным за сделку назначают только того, у кого это право в её направлении. */
  DEAL_WRITE: 'deal.write',
  /** Сменить ответственного за сделку. */
  DEAL_REASSIGN: 'deal.reassign',
  /** Задачи, привязанные к сделкам. */
  DEAL_TASK_READ: 'deal.task.read',
  CONTRACT_SCOPE_READ: 'contract.scope.read',
  CONTRACT_READ: 'contract.read',
  DOCUMENT_TEMPLATES_READ: 'document_templates.read',
  DOCUMENT_TEMPLATES_WRITE: 'document_templates.write',
  CONTRACT_WRITE: 'contract.write',
  CONTRACT_NUMBER_WRITE: 'contract.number.write',
  CONTRACT_SIGN: 'contract.sign',
  /** Решение по версии договора. В решении хранится роль, которая дала это право. */
  CONTRACT_APPROVE: 'contract.approve',
  PROJECT_READ: 'project.read',
  PROJECT_LINK_READ: 'project.link.read',
  PROJECT_DISTRIBUTION_READ: 'project.distribution.read',
  PROJECT_SCOPE_READ: 'project.scope.read',
  PROJECT_SCOPE_ALL_READ: 'project.scope.all.read',
  PROJECT_CREATE: 'project.create',
  PROJECT_WRITE: 'project.write',
  PROJECT_PERIOD_WRITE: 'project.period.write',
  /** Оценка качества участников AdWave за период: пять критериев и решение о бонусе. */
  PROJECT_QUALITY_READ: 'project.quality.read',
  PROJECT_QUALITY_WRITE: 'project.quality.write',
  PROJECT_TEAM_WRITE: 'project.team.write',
  PROJECT_HANDOVER: 'project.handover',
  PROJECT_TARGET_ASSIGN: 'project.target.assign',
  PROJECT_SCOPE_ASSIGN: 'project.scope.assign',
  PRELIMINARY_TEAM_READ: 'preliminary_team.read',
  PRELIMINARY_TEAM_WRITE: 'preliminary_team.write',
  PROLONGATION_READ: 'prolongation.read',
  PROLONGATION_WRITE: 'prolongation.write',
  /**
   * Управленческая аналитика на главной. Открывает только обзор: каждый блок считается
   * по собственным правам роли (сделки, проекты, пролонгация, начисления, маржа) и их областям.
   */
  ANALYTICS_READ: 'analytics.read',
  /** Маржа проекта. */
  PROJECT_FINANCE_READ: 'project.finance.read',
  /** Задачи, привязанные к проектам. */
  TASK_READ: 'task.read',
  /**
   * Поставить задачу. С областью ALL — по любой записи, в том числе вне проектной команды
   * и по сделке; с ASSIGNED — в своём проекте, видеографу. Кому ещё — права task.assign.*.
   */
  TASK_CREATE: 'task.create',
  /** Любому участнику своего проекта (ТЗ №2 §5: тимлид). Каталог: Задачи › Постановка задач. */
  TASK_ASSIGN_MEMBERS: 'task.assign.members',
  /** SMM, таргетологу и сайтологу своего проекта (ТЗ №2 §5: опер. маркетолог). */
  TASK_ASSIGN_MARKETING: 'task.assign.marketing',
  /**
   * По своей роли в проекте (ТЗ №2 §5: исполнитель): SMM — монтажёру и дизайнеру,
   * таргетолог — им же и сайтологу.
   */
  TASK_ASSIGN_BY_PROJECT_ROLE: 'task.assign.by_project_role',
  TASK_EXECUTE: 'task.execute',
  TASK_REVIEW: 'task.review',
  TASK_CANCEL: 'task.cancel',
  TASK_DELETE: 'task.delete',
  TASK_REASSIGN: 'task.reassign',
  EVENT_READ: 'event.read',
  STRATEGY_SESSION_WRITE: 'strategy_session.write',
  TEAM_READ: 'team.read',
  WORKLOAD_READ: 'workload.read',
  /** Оклады, ставки и условия оплаты. */
  COMPENSATION_READ: 'compensation.read',
  COMPENSATION_WRITE: 'compensation.write',
  BASE_RATES_READ: 'base_rates.read',
  BASE_RATES_WRITE: 'base_rates.write',
  ACCRUAL_READ: 'accrual.read',
  ACCRUAL_BASIS_READ: 'accrual.basis.read',
  /** Предпросмотр и запуск расчёта начислений месяца: только черновики (ADR-29). */
  ACCRUAL_CALCULATE: 'accrual.calculate',
  /** Подтверждение основания проектной ставки, начислений и расчётного месяца. */
  ACCRUAL_APPROVE: 'accrual.approve',
  ACCRUAL_PERIOD_CLOSE: 'accrual.period.close',
  /** Ведомость Production: передать на проверку и вернуть на доработку (ADR-37 п. 10). */
  ACCRUAL_STATEMENT_SUBMIT: 'accrual.statement.submit',
  ACCRUAL_STATEMENT_RETURN: 'accrual.statement.return',
  /** Корректировка подтверждённого начисления с причиной. */
  ACCRUAL_ADJUST: 'accrual.adjust',
  /** Выгрузка реестра начислений в CSV по разрешённым полям (P1). */
  ACCRUAL_EXPORT: 'accrual.export',
  /** Производственный календарь: рабочие дни месяца. */
  FINANCE_CALENDAR_READ: 'finance.calendar.read',
  FINANCE_CALENDAR_WRITE: 'finance.calendar.write',
  FINANCE_PARAMETERS_READ: 'finance.parameters.read',
  FINANCE_PARAMETERS_WRITE: 'finance.parameters.write',
  FINANCE_PARAMETERS_ACTIVATE: 'finance.parameters.activate',
  /** Счета, оплаты и график платежей клиентов. */
  INVOICE_READ: 'invoice.read',
  /** Услуги и пакеты вместе с ценами. */
  CATALOG_READ: 'catalog.read',
  CATALOG_WRITE: 'catalog.write',
  /** ФИО, должность и специализации. Контакты, заметки и ставки — отдельные права. */
  EMPLOYEES_READ: 'employees.read',
  /** Телефон и email сотрудника. */
  EMPLOYEES_CONTACTS_READ: 'employees.contacts.read',
  EMPLOYEES_NOTES_READ: 'employees.notes.read',
  EMPLOYEES_WRITE: 'employees.write',
  /** Направления, единицы работ, роли в проекте, причины, шкала сложности, курсы валют. */
  REFERENCES_READ: 'references.read',
  /** Те же справочники, кроме направлений: для них есть directions.manage. */
  REFERENCES_WRITE: 'references.write',
  DIRECTIONS_MANAGE: 'directions.manage',
  /** Раздел «Пользователи». Какими учётными записями можно управлять — account-management.ts. */
  USERS_MANAGE: 'users.manage',
  USERS_MANAGE_STANDARD: 'users.manage.standard',
  USERS_MANAGE_MANAGEMENT: 'users.manage.management',
  /** Роли и каталог доступа: что они разрешают. Нужно тем, кто выдаёт роли. */
  ROLES_READ: 'roles.read',
  /** Создать, изменить, отправить в архив и восстановить роль (решение ПМ №34). */
  ROLES_MANAGE: 'roles.manage',
  /** Общий журнал: в нём есть старые и новые значения, в том числе финансовые. */
  AUDIT_READ: 'audit.read',
  /** Журнал доступов: учётные записи и роли, без финансовых значений. */
  ACCESS_LOG_READ: 'access_log.read',
  PERSONAL_DATA_EXPORT: 'personal_data.export',
  PERSONAL_DATA_ERASE: 'personal_data.erase',
} as const;

export type Permission = (typeof P)[keyof typeof P];

/**
 * Область видимости разрешения:
 * ALL — все записи; RESPONSIBLE — пользователь ответственный; TEAM — его постоянная команда;
 * ASSIGNED — проекты, куда он назначен; PARTICIPANT — он постановщик, получатель или
 * участник события; SELF — только данные о нём самом.
 */
export const SCOPES = [
  'ALL',
  'RESPONSIBLE',
  'TEAM',
  'ASSIGNED',
  'PARTICIPANT',
  'SELF',
] as const;

export type Scope = (typeof SCOPES)[number];

/** Подписи областей в настройке ролей. */
export const SCOPE_LABELS: Readonly<Record<Scope, string>> = {
  ALL: 'Все записи',
  RESPONSIBLE: 'Где ответственный',
  TEAM: 'Своей команды',
  ASSIGNED: 'Проекты, куда назначен',
  PARTICIPANT: 'Где постановщик, исполнитель или участник',
  SELF: 'Только о себе',
};

/** Области, для которых нужно условие: какие записи в них входят. */
export type LimitedScope = Exclude<Scope, 'ALL'>;

export interface Grant {
  readonly permission: Permission;
  readonly scope: Scope;
}
