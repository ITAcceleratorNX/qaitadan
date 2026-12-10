import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { Permission } from '../features/auth/AuthContext';
import type { GrantResponse } from '../shared/api/schema';
import type { IconName } from '../shared/ui/Icon';

export type Grant = Pick<GrantResponse, 'permission' | 'scope'>;

/**
 * Нужное право. С областями — только в них: например, ставки ролей не бывают «своими»,
 * и право на собственную компенсацию (SELF) вкладку ставок не открывает.
 */
export type Need =
  Permission | { permission: Permission; scopes: readonly Grant['scope'][] };

/** Код страницы загружается, только когда её открыли. Без страницы — «Раздел в разработке». */
type Page = LazyExoticComponent<ComponentType>;

/** Вкладка раздела: свой адрес, своё право и своя страница. */
export type Tab = {
  slug: string;
  label: string;
  description: string;
  /** Вкладка видна, если есть хотя бы одно из прав */
  anyOf: readonly Need[];
  page?: Page;
  /**
   * Карточка записи по адресу `<раздел>/<вкладка>/<id>`: прямая ссылка и обновление
   * страницы открывают её же. Id карточка берёт из useRecordId().
   */
  detail?: Page;
};

export type Section = {
  path: string;
  label: string;
  icon: IconName;
  /** Назначение раздела: подзаголовок страницы */
  description: string;
  /**
   * Раздел виден, если есть хотя бы одно из прав. Не задано — любому, у кого есть права.
   * У раздела с вкладками права берутся из вкладок.
   */
  anyOf?: readonly Need[];
  /** Записи раздела относятся к направлениям: в шапке — выбор направления */
  byDirection?: boolean;
  page?: Page;
  tabs?: readonly Tab[];
};

const CATALOG_HINT =
  'Перетащите карточку между колонками. На карточке — сотрудник и срок действия.';

/** Меню CRM (§3 ТЗ). Калькулятор — внутри сделки, пролонгация — внутри проекта. */
export const SECTIONS: readonly Section[] = [
  {
    path: '/',
    label: 'Главная',
    icon: 'home',
    description: 'Обзор и управленческие показатели.',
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
        anyOf: ['project.read', 'project.scope.read', 'project.link.read'],
        page: lazy(() => import('../features/projects/ProjectsTab')),
        detail: lazy(() => import('../features/projects/card/ProjectCardPage')),
      },
      {
        slug: 'launch',
        label: 'Ожидают запуска',
        description:
          'Подписанные договоры, по которым проект не создан, и чего для этого не хватает.',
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
    ],
  },
  {
    path: '/tasks',
    label: 'Задачи',
    icon: 'tasks',
    description: 'Постановка, выполнение, проверка и приёмка.',
    anyOf: ['task.read'],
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
      },
    ],
  },
  {
    path: '/calendar',
    label: 'Календарь',
    icon: 'calendar',
    description: 'Встречи, стратсессии и события.',
    anyOf: ['event.read'],
  },
  {
    path: '/documents',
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
        slug: 'overview',
        label: 'Обзор',
        description: 'Себестоимость, начисления и маржа.',
        anyOf: [
          'accrual.read',
          'invoice.read',
          'project.finance.read',
          'compensation.read',
        ],
      },
      {
        // ТЗ №3 §2: финансовые настройки — страница «Финансов», не пункт меню
        slug: 'settings',
        label: 'Финансовые настройки',
        description:
          'Общий финансовый профиль агентства: действующая версия, выбор на дату и история.',
        anyOf: ['finance.parameters.read'],
        page: lazy(() => import('../features/finance/FinanceSettingsPage')),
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
