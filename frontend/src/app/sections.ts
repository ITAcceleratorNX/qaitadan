import { lazy } from 'react';
import type { Section } from './sectionTypes';

export type { Grant, Need, Section, Tab, TabGroup } from './sectionTypes';

const CATALOG_HINT =
  'Перетащите карточку между колонками. На карточке — сотрудник и срок действия.';

const REPORTS = {
  label: 'Отчёты',
  description: 'Маржа проектов и начисления: по направлениям и вместе.',
};
const PAYROLL = {
  label: 'Зарплата',
  description: 'Расчёт месяца и ведомости AdWave и Production.',
};
const FINANCE_SETTINGS = {
  label: 'Настройки',
  description: 'Финансовый профиль, правила зарплаты и рабочие дни.',
};

/** Меню CRM (§3 ТЗ). Калькулятор — внутри сделки, пролонгация — внутри проекта. */
export const SECTIONS: readonly Section[] = [
  {
    path: '/',
    label: 'Главная',
    icon: 'home',
    description: 'Обзор и управленческие показатели.',
    page: lazy(() => import('../features/home/HomePage')),
  },
  {
    path: '/sales',
    label: 'Продажи',
    icon: 'sales',
    description: 'Воронка, сделки, калькулятор и КП.',
    anyOf: ['deal.read'],
    byDirection: true,
    page: lazy(() => import('../features/sales/SalesPage')),
  },
  {
    path: '/clients',
    label: 'Клиенты',
    icon: 'clients',
    description: 'Клиентская база и история сотрудничества.',
    anyOf: ['client.minimal.read'],
    page: lazy(() => import('../features/clients/ClientsPage')),
  },
  {
    path: '/projects',
    label: 'Проекты',
    icon: 'projects',
    description: 'Карточки проектов, команда, объёмы, пролонгация.',
    byDirection: true,
    tabs: [
      {
        slug: 'list',
        label: 'Проекты',
        description:
          'Реестр проектов: статус, сроки, ответственный, сложность и команда.',
        // «Только ссылка для учёта» (project.link.read) карточку не открывает: в реестре
        // были бы строки без названий
        anyOf: [
          'project.read',
          'project.scope.read',
          'project.distribution.read',
        ],
        page: lazy(() => import('../features/projects/ProjectsTab')),
        detail: lazy(() => import('../features/projects/card/ProjectCardPage')),
      },
      {
        slug: 'launch',
        label: 'Ожидают запуска',
        description: 'Подписанные договоры без проекта и чего не хватает.',
        anyOf: ['project.create'],
        page: lazy(() => import('../features/projects/LaunchQueueTab')),
      },
      {
        slug: 'preliminary',
        label: 'Подбор команды',
        description: 'Кандидаты в команду до подписания договора.',
        anyOf: ['preliminary_team.read'],
        page: lazy(() => import('../features/projects/PreliminaryTeamsTab')),
      },
      {
        slug: 'prolongation',
        label: 'Пролонгация',
        description:
          'Даты продления, ответственный, подготовка отчёта и созвона, просрочка и итог.',
        anyOf: ['prolongation.read'],
        page: lazy(() => import('../features/prolongation/ProlongationTab')),
      },
    ],
  },
  {
    path: '/tasks',
    label: 'Задачи',
    icon: 'tasks',
    description: 'Постановка, выполнение, проверка и приёмка.',
    anyOf: ['task.read'],
    byDirection: true,
    page: lazy(() => import('../features/tasks/TasksPage')),
    detail: lazy(() => import('../features/tasks/card/TaskCardPage')),
  },
  {
    path: '/team',
    label: 'Команда',
    icon: 'team',
    description: 'Сотрудники, специализации и загрузка.',
    byDirection: true,
    tabs: [
      {
        slug: 'employees',
        label: 'Сотрудники',
        description:
          'Сотрудники и внешние исполнители: специализации, направления и ответственный менеджер.',
        anyOf: ['employees.read'],
        page: lazy(() => import('../features/employees/EmployeesTab')),
        detail: lazy(() => import('../features/employees/EmployeeCardPage')),
      },
      {
        slug: 'workload',
        label: 'Загрузка',
        description: 'Загрузка сотрудников по проектам и нормативам.',
        anyOf: ['workload.read'],
        page: lazy(() => import('../features/workload/WorkloadTab')),
      },
    ],
  },
  {
    path: '/calendar',
    label: 'Календарь',
    icon: 'calendar',
    description: 'Встречи, стратсессии и события.',
    anyOf: ['event.read'],
    page: lazy(() => import('../features/calendar/CalendarPage')),
  },
  {
    path: '/documents',
    page: lazy(() => import('../features/documents/DocumentsPage')),
    label: 'Документы',
    icon: 'documents',
    description: 'Договоры, приложения и согласование.',
    anyOf: ['contract.read', 'contract.scope.read'],
    byDirection: true,
  },
  {
    path: '/finance',
    label: 'Финансы',
    icon: 'finance',
    description: 'Себестоимость, начисления и маржа.',
    tabs: [
      {
        slug: 'consolidated-report',
        group: REPORTS,
        label: 'Сводный отчёт',
        description:
          'AdWave и Production вместе: маржа проектов и начисления за месяц, состав итогов и выгрузка в Excel.',
        requires: 'analytics.read',
        anyOf: [
          'project.finance.read',
          'accrual.basis.read',
          { permission: 'accrual.read', scopes: ['ALL'] },
        ],
        page: lazy(
          () =>
            import('../features/consolidated-report/ConsolidatedReportPage'),
        ),
      },
      {
        slug: 'adwave-report',
        group: REPORTS,
        label: 'Отчёт AdWave',
        description:
          'Экономика договорных периодов и начисления за месяц: итоги, расшифровка и выгрузка в Excel.',
        requires: 'analytics.read',
        anyOf: ['project.finance.read', 'accrual.basis.read'],
        page: lazy(() => import('../features/adwave-report/AdwaveReportPage')),
      },
      {
        slug: 'production-report',
        group: REPORTS,
        label: 'Отчёт Production',
        description:
          'Маржа проектов Qaitadan Production: план, факт, причины отклонений и выгрузка в Excel.',
        requires: 'analytics.read',
        anyOf: ['project.finance.read'],
        page: lazy(
          () => import('../features/production-economics/ProductionReportPage'),
        ),
      },
      {
        slug: 'adwave-payroll',
        group: { ...PAYROLL, choice: 'AdWave', pays: 'ADWAVE' },
        label: 'Зарплата AdWave',
        description:
          'Предварительный расчёт зарплаты AdWave за месяц: итоги, расшифровка до источников и поправки.',
        // С доступом «только свои» реестр направления сервер не отдаёт
        anyOf: [{ permission: 'accrual.basis.read', scopes: ['ALL'] }],
        page: lazy(
          () => import('../features/adwave-payroll/AdwavePayrollPage'),
        ),
      },
      {
        slug: 'production-payroll',
        group: {
          ...PAYROLL,
          choice: 'Production',
          pays: 'PRODUCTION',
          view: 'Расчёт',
        },
        label: 'Начисления Production',
        description:
          'Зарплата Production за месяц: оклады, проекты, сдельные работы и комиссии с расшифровкой до источника.',
        // Свои начисления открыты в карточке сотрудника, реестр — только по всему направлению
        anyOf: [{ permission: 'accrual.read', scopes: ['ALL'] }],
        page: lazy(
          () => import('../features/production-payroll/ProductionPayrollPage'),
        ),
      },
      {
        slug: 'production-statements',
        group: {
          ...PAYROLL,
          choice: 'Production',
          pays: 'PRODUCTION',
          view: 'Ведомости',
        },
        label: 'Ведомости Production',
        description:
          'Ведомость зарплаты Production за месяц: проверка, утверждение, остатки следующих месяцев и выгрузка в Excel.',
        anyOf: [{ permission: 'accrual.read', scopes: ['ALL'] }],
        page: lazy(
          () =>
            import('../features/production-statements/ProductionStatementsPage'),
        ),
      },
      {
        slug: 'accruals',
        label: 'Начисления',
        description: 'Начисления за месяц: расчёт, подтверждение, закрытие.',
        anyOf: ['accrual.read'],
        page: lazy(() => import('../features/accruals/AccrualsPage')),
      },
      {
        slug: 'economics',
        label: 'Экономика проектов',
        description: 'План против расчётного факта по периодам договора.',
        anyOf: ['project.finance.read'],
        page: lazy(
          () => import('../features/project-economics/ProjectEconomicsPage'),
        ),
      },
      {
        slug: 'settings',
        group: { ...FINANCE_SETTINGS, choice: 'Профиль и правила' },
        label: 'Финансовые настройки',
        description:
          'Финансовый профиль агентства и схемы оплаты AdWave: действующие версии, выбор на дату и история.',
        anyOf: ['finance.parameters.read', 'base_rates.read'],
        page: lazy(() => import('../features/finance/FinanceSettingsPage')),
      },
      {
        slug: 'calendar',
        group: { ...FINANCE_SETTINGS, choice: 'Производственный календарь' },
        label: 'Производственный календарь',
        description: 'Рабочие дни месяцев для пропорции окладов.',
        anyOf: ['finance.calendar.read'],
        page: lazy(() => import('../features/work-calendar/WorkCalendarPage')),
      },
    ],
  },
  {
    path: '/references',
    label: 'Справочники',
    icon: 'references',
    description: 'Услуги, пакеты, ставки, нормативы.',
    byDirection: true,
    tabs: [
      {
        slug: 'services',
        label: 'Услуги',
        description: CATALOG_HINT,
        anyOf: ['catalog.read'],
        page: lazy(() => import('../features/catalog/ServicesTab')),
      },
      {
        slug: 'packages',
        label: 'Пакеты',
        description: CATALOG_HINT,
        anyOf: ['catalog.read'],
        page: lazy(() => import('../features/catalog/PackagesTab')),
      },
      {
        slug: 'directions',
        label: 'Направления',
        description:
          'Направления агентства. Направление записи не выдаёт прав доступа.',
        anyOf: ['references.read'],
        page: lazy(() => import('../features/references/DirectionsTab')),
      },
      {
        slug: 'work-units',
        label: 'Единицы работ',
        description:
          'В чём измеряется объём работ: целое или дробное количество.',
        anyOf: ['references.read'],
        page: lazy(() => import('../features/references/WorkUnitsTab')),
      },
      {
        slug: 'specializations',
        label: 'Специализации',
        description:
          'Квалификации исполнителей и направления, в которых они доступны. Это не роли CRM.',
        // Список специализаций backend отдаёт по employees.read
        anyOf: ['employees.read'],
        page: lazy(() => import('../features/references/SpecializationsTab')),
      },
      {
        slug: 'rates',
        label: 'Ставки',
        description: 'Базовые ставки специализаций по схемам оплаты.',
        // Реестр ставок — отдельное право: своя компенсация (SELF) его не открывает
        anyOf: ['base_rates.read'],
        page: lazy(() => import('../features/rates/RatesTab')),
      },
      {
        slug: 'norms',
        label: 'Нормативы',
        description: 'Общие нормативы загрузки — ориентиры, а не лимиты.',
        anyOf: ['workload.read'],
        page: lazy(() => import('../features/capacity/NormsTab')),
      },
    ],
  },
  {
    path: '/settings',
    label: 'Настройки',
    icon: 'settings',
    description: 'Пользователи, роли и доступы.',
    tabs: [
      {
        slug: 'users',
        label: 'Пользователи',
        description: 'Учётные записи CRM: создание и назначение ролей.',
        anyOf: ['users.manage'],
        page: lazy(() => import('../features/users/UsersPage')),
      },
      {
        slug: 'roles',
        label: 'Роли',
        description:
          'Что разрешает каждая роль: права по разделам и направления.',
        anyOf: ['roles.read'],
        page: lazy(() => import('../features/roles/RolesPage')),
      },
      {
        slug: 'access-log',
        label: 'Журнал доступов',
        description: 'Вход, пароли, роли и отключение учётных записей.',
        anyOf: ['access_log.read'],
        page: lazy(() => import('../features/access-log/AccessLogPage')),
      },
    ],
  },
];
