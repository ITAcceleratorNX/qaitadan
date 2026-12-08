import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { useAuth, type Permission } from '../features/auth/AuthContext';
import type { GrantResponse } from '../shared/api/schema';
import type { IconName } from '../shared/ui/Icon';

type Grant = Pick<GrantResponse, 'permission' | 'scope'>;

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
    anyOf: ['project.read', 'project.scope.read'],
    byDirection: true,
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
    anyOf: [
      'accrual.read',
      'invoice.read',
      'finance.parameters.read',
      'project.finance.read',
      'compensation.read',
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
        slug: 'rates',
        label: 'Ставки',
        description: 'Базовые ставки проектных ролей.',
        anyOf: [{ permission: 'compensation.read', scopes: ['ALL'] }],
      },
      {
        slug: 'norms',
        label: 'Нормативы',
        description: 'Нормативы загрузки сотрудников.',
        anyOf: ['workload.read'],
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

/**
 * Проверка «хотя бы одно из прав». Без списка — любое право:
 * так открыта Главная. Данные всё равно защищает backend.
 */
export type Allows = (anyOf: readonly Need[] | undefined) => boolean;

function satisfies(grant: Grant, need: Need) {
  return typeof need === 'string'
    ? grant.permission === need
    : grant.permission === need.permission && need.scopes.includes(grant.scope);
}

export function allowsWith(grants: readonly Grant[]): Allows {
  return (anyOf) =>
    anyOf === undefined
      ? grants.length > 0
      : anyOf.some((need) => grants.some((grant) => satisfies(grant, need)));
}

/** Раздел виден, если открыта хотя бы одна его вкладка. */
export function sectionAllowed(section: Section, allows: Allows) {
  return section.tabs
    ? section.tabs.some((tab) => allows(tab.anyOf))
    : allows(section.anyOf);
}

/** Пункты меню: разделы и вкладки, на которые есть права. */
export function visibleSections(allows: Allows): Section[] {
  return SECTIONS.filter((section) => sectionAllowed(section, allows)).map(
    (section) =>
      section.tabs
        ? { ...section, tabs: section.tabs.filter((tab) => allows(tab.anyOf)) }
        : section,
  );
}

export const tabPath = (section: Section, tab: Tab) =>
  `${section.path}/${tab.slug}`;

/** Что показать по адресу. Меню, шапка и рабочая область решают это одинаково. */
export type PageMatch =
  | { kind: 'page'; section: Section; tab?: Tab }
  | { kind: 'redirect'; to: string }
  | { kind: 'forbidden' }
  | { kind: 'not-found' };

function findSection(path: string) {
  return SECTIONS.find((section) =>
    section.path === '/'
      ? path === '/'
      : path === section.path || path.startsWith(`${section.path}/`),
  );
}

export function resolvePage(pathname: string, allows: Allows): PageMatch {
  const path =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname;
  const section = findSection(path);
  if (!section) return { kind: 'not-found' };
  const rest = path.slice(section.path.length);

  if (!section.tabs) {
    if (rest !== '') return { kind: 'not-found' };
    return allows(section.anyOf)
      ? { kind: 'page', section }
      : { kind: 'forbidden' };
  }

  const open = section.tabs.filter((tab) => allows(tab.anyOf));
  const [first] = open;
  if (!first) return { kind: 'forbidden' };
  if (rest === '') return { kind: 'redirect', to: tabPath(section, first) };

  const tab = section.tabs.find(({ slug }) => `/${slug}` === rest);
  if (!tab) return { kind: 'not-found' };
  if (!open.includes(tab)) return { kind: 'forbidden' };
  return { kind: 'page', section: { ...section, tabs: open }, tab };
}

/** Проверка прав текущего пользователя для меню и маршрутов. */
export function useAllows(): Allows {
  const { user } = useAuth();
  return allowsWith(user?.grants ?? []);
}
