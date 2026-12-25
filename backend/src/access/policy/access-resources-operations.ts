import { P } from './permissions';
import {
  type AccessResource,
  READ,
  WRITE,
  needs,
  resource,
  single,
} from './access-levels';

/** Ресурсы каталога: задачи и календарь, команда, деньги, справочники и система. */
export const OPERATIONS_RESOURCES: readonly AccessResource[] = [
  // ─── Задачи и календарь ────────────────────────────────────────────────────
  resource('tasks', 'WORK', 'Задачи по проектам', [
    {
      code: 'READ',
      name: READ,
      adds: [P.TASK_READ],
      scopes: ['ALL', 'ASSIGNED', 'PARTICIPANT'],
    },
    {
      code: 'WORK',
      name: 'Выполнение, приёмка, отмена и удаление своих задач',
      adds: [P.TASK_EXECUTE, P.TASK_REVIEW, P.TASK_CANCEL, P.TASK_DELETE],
      scopes: ['PARTICIPANT'],
    },
  ]),
  single('task_create', 'WORK', 'Постановка задач', {
    name: 'Видеографу в своём проекте, с областью «Все» — кому угодно',
    adds: [P.TASK_CREATE],
    scopes: ['ALL', 'ASSIGNED'],
  }),
  single(
    'task_assign_members',
    'WORK',
    'Задачи любому участнику проекта',
    { adds: [P.TASK_ASSIGN_MEMBERS], scopes: ['ASSIGNED'] },
    [needs('task_create', 'ALLOWED')],
  ),
  single(
    'task_assign_marketing',
    'WORK',
    'Задачи SMM, таргетологу и сайтологу',
    { adds: [P.TASK_ASSIGN_MARKETING], scopes: ['ASSIGNED'] },
    [needs('task_create', 'ALLOWED')],
  ),
  single(
    'task_assign_by_project_role',
    'WORK',
    'Задачи по своей роли в проекте',
    { adds: [P.TASK_ASSIGN_BY_PROJECT_ROLE], scopes: ['ASSIGNED'] },
    [needs('task_create', 'ALLOWED')],
  ),
  single('task_reassign', 'WORK', 'Передача задач', {
    adds: [P.TASK_REASSIGN],
    scopes: ['ALL'],
    sensitive: true,
  }),
  single('events', 'WORK', 'События', {
    name: READ,
    adds: [P.EVENT_READ],
    scopes: ['ALL', 'ASSIGNED', 'PARTICIPANT'],
  }),
  single(
    'strategy_sessions',
    'WORK',
    'Стратегические сессии',
    {
      name: 'Согласование и участники',
      adds: [P.STRATEGY_SESSION_WRITE],
      scopes: ['ALL', 'ASSIGNED'],
    },
    [needs('events', 'READ')],
  ),

  // ─── Команда ───────────────────────────────────────────────────────────────
  resource('employees', 'TEAM', 'Сотрудники: ФИО, должность, специализации', [
    { code: 'READ', name: READ, adds: [P.EMPLOYEES_READ], scopes: ['ALL'] },
    {
      code: 'WRITE',
      name: WRITE,
      adds: [P.EMPLOYEES_WRITE],
      sensitive: true,
      // Форма карточки отправляет все поля: кто её меняет, должен их видеть, иначе затрёт
      requires: [
        needs('employee_contacts', 'READ'),
        needs('employee_notes', 'READ'),
        needs('compensation', 'READ'),
      ],
    },
  ]),
  single(
    'employee_contacts',
    'TEAM',
    'Телефон и email сотрудников',
    {
      name: READ,
      adds: [P.EMPLOYEES_CONTACTS_READ],
      scopes: ['ALL', 'TEAM', 'ASSIGNED'],
    },
    [needs('employees', 'READ')],
  ),
  single(
    'employee_notes',
    'TEAM',
    'Служебные сведения о сотрудниках',
    {
      name: READ,
      adds: [P.EMPLOYEES_NOTES_READ],
      scopes: ['ALL'],
      sensitive: true,
    },
    [needs('employees', 'READ')],
  ),
  single('team', 'TEAM', 'Состав команды', {
    name: READ,
    adds: [P.TEAM_READ],
    scopes: ['ALL', 'TEAM', 'ASSIGNED'],
  }),
  single('workload', 'TEAM', 'Загрузка', {
    name: READ,
    adds: [P.WORKLOAD_READ],
    scopes: ['ALL', 'TEAM', 'SELF'],
  }),

  // ─── Деньги ────────────────────────────────────────────────────────────────
  resource('compensation', 'MONEY', 'Оклады, ставки и условия оплаты', [
    {
      code: 'READ',
      name: READ,
      adds: [P.COMPENSATION_READ],
      scopes: ['ALL', 'SELF'],
      sensitive: true,
    },
    // Свои ставки менять нельзя: только у всех сотрудников
    {
      code: 'WRITE',
      name: WRITE,
      adds: [P.COMPENSATION_WRITE],
      scopes: ['ALL'],
    },
  ]),
  resource('base_rates', 'MONEY', 'Базовые ставки по специализациям', [
    {
      code: 'READ',
      name: READ,
      adds: [P.BASE_RATES_READ],
      scopes: ['ALL'],
      sensitive: true,
    },
    {
      code: 'WRITE',
      name: WRITE,
      adds: [P.BASE_RATES_WRITE],
      scopes: ['ALL'],
      sensitive: true,
    },
  ]),
  resource('accruals', 'MONEY', 'Начисления', [
    {
      code: 'READ',
      name: READ,
      adds: [P.ACCRUAL_READ],
      scopes: ['ALL', 'SELF'],
      sensitive: true,
    },
    {
      code: 'BASIS',
      name: 'Чтение с основаниями начислений',
      adds: [P.ACCRUAL_BASIS_READ],
    },
  ]),
  // Права на расчёт и подтверждение по умолчанию не выдаются (ТЗ финансов §7, ADR-29)
  single(
    'accrual_calculation',
    'MONEY',
    'Расчёт начислений',
    {
      name: 'Расчёт месяца (черновики), база комиссии и оклад за неполный месяц',
      adds: [P.ACCRUAL_CALCULATE],
      scopes: ['ALL'],
      sensitive: true,
    },
    [needs('accruals', 'BASIS')],
  ),
  single(
    'payroll_statement_submit',
    'MONEY',
    'Отправка ведомости Production на проверку',
    { adds: [P.ACCRUAL_STATEMENT_SUBMIT], scopes: ['ALL'], sensitive: true },
    [needs('accruals', 'BASIS')],
  ),
  single(
    'payroll_statement_return',
    'MONEY',
    'Возврат ведомости Production на доработку',
    { adds: [P.ACCRUAL_STATEMENT_RETURN], scopes: ['ALL'], sensitive: true },
    [needs('accruals', 'BASIS')],
  ),
  single(
    'accrual_approval',
    'MONEY',
    'Подтверждение начислений',
    {
      name: 'Подтверждение оснований, начислений, ведомости и расчётного месяца',
      adds: [P.ACCRUAL_APPROVE],
      scopes: ['ALL'],
      sensitive: true,
    },
    [needs('accrual_calculation', 'ALLOWED')],
  ),
  single(
    'accrual_period_close',
    'MONEY',
    'Закрытие расчётного месяца',
    { adds: [P.ACCRUAL_PERIOD_CLOSE], scopes: ['ALL'], sensitive: true },
    [needs('accrual_approval', 'ALLOWED')],
  ),
  single(
    'accrual_adjustments',
    'MONEY',
    'Корректировки начислений',
    { adds: [P.ACCRUAL_ADJUST], scopes: ['ALL'], sensitive: true },
    [needs('accruals', 'BASIS')],
  ),
  // Выгрузка по умолчанию не выдаётся: файл уходит из CRM вместе с суммами (ADR-29)
  single(
    'accrual_export',
    'MONEY',
    'Выгрузка начислений',
    {
      name: 'Выгрузка реестра, ведомости Production и отчёта AdWave',
      adds: [P.ACCRUAL_EXPORT],
      scopes: ['ALL'],
      sensitive: true,
    },
    [needs('accruals', 'READ')],
  ),
  resource('work_calendar', 'MONEY', 'Производственный календарь', [
    {
      code: 'READ',
      name: READ,
      adds: [P.FINANCE_CALENDAR_READ],
      scopes: ['ALL'],
    },
    {
      code: 'WRITE',
      name: 'Чтение, исключения и подтверждение месяца',
      adds: [P.FINANCE_CALENDAR_WRITE],
      sensitive: true,
    },
  ]),
  resource('finance_parameters', 'MONEY', 'Финансовые параметры', [
    {
      code: 'READ',
      name: READ,
      adds: [P.FINANCE_PARAMETERS_READ],
      scopes: ['ALL'],
      sensitive: true,
    },
    {
      code: 'WRITE',
      name: WRITE,
      adds: [P.FINANCE_PARAMETERS_WRITE],
      scopes: ['ALL'],
      sensitive: true,
    },
    {
      code: 'ACTIVATE',
      name: 'Запись и активация',
      adds: [P.FINANCE_PARAMETERS_ACTIVATE],
      scopes: ['ALL'],
      sensitive: true,
    },
  ]),
  single('invoices', 'MONEY', 'Счета, оплаты и график платежей', {
    name: READ,
    adds: [P.INVOICE_READ],
    scopes: ['ALL'],
    sensitive: true,
  }),

  // ─── Аналитика ─────────────────────────────────────────────────────────────
  single('analytics', 'ANALYTICS', 'Управленческая аналитика', {
    name: READ,
    adds: [P.ANALYTICS_READ],
    scopes: ['ALL'],
  }),

  // ─── Справочники и система ─────────────────────────────────────────────────
  resource('references', 'SYSTEM', 'Справочники', [
    { code: 'READ', name: READ, adds: [P.REFERENCES_READ], scopes: ['ALL'] },
    {
      code: 'WRITE',
      name: 'Чтение и изменение, кроме направлений',
      adds: [P.REFERENCES_WRITE],
      sensitive: true,
    },
  ]),
  resource('catalog', 'SYSTEM', 'Каталог услуг и пакетов с ценами', [
    { code: 'READ', name: READ, adds: [P.CATALOG_READ], scopes: ['ALL'] },
    { code: 'WRITE', name: WRITE, adds: [P.CATALOG_WRITE], sensitive: true },
  ]),
  single('access_log', 'SYSTEM', 'Журнал доступов', {
    name: READ,
    adds: [P.ACCESS_LOG_READ],
    scopes: ['ALL'],
    sensitive: true,
  }),
  single('audit', 'SYSTEM', 'Общий журнал изменений', {
    name: READ,
    adds: [P.AUDIT_READ],
    scopes: ['ALL'],
    sensitive: true,
  }),
];
