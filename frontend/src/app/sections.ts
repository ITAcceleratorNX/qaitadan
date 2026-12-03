import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { useAuth, type Permission } from '../features/auth/AuthContext';

const CATALOG_SUBTITLE =
  'Перетащите карточку между колонками. На карточке — сотрудник и срок действия.';

export type Section = {
  path: string;
  label: string;
  subtitle: string;
  permission: Permission;
  /** Записи раздела относятся к направлениям: в шапке — выбор направления */
  byDirection?: boolean;
  /** Код раздела загружается, только когда его открыли */
  page: LazyExoticComponent<ComponentType>;
};

export const SECTIONS: Section[] = [
  {
    path: '/directories/services',
    label: 'Услуги',
    subtitle: CATALOG_SUBTITLE,
    permission: 'catalog.read',
    byDirection: true,
    page: lazy(() => import('../features/catalog/ServicesTab')),
  },
  {
    path: '/directories/packages',
    label: 'Пакеты',
    subtitle: CATALOG_SUBTITLE,
    permission: 'catalog.read',
    byDirection: true,
    page: lazy(() => import('../features/catalog/PackagesTab')),
  },
  {
    path: '/directories/employees',
    label: 'Сотрудники',
    subtitle:
      'Сотрудники и внешние исполнители: специализации, направления и ответственный менеджер.',
    permission: 'employees.read',
    byDirection: true,
    page: lazy(() => import('../features/employees/EmployeesTab')),
  },
  {
    path: '/users',
    label: 'Пользователи',
    subtitle: 'Учётные записи CRM: создание и назначение ролей.',
    permission: 'users.manage',
    page: lazy(() => import('../features/users/UsersPage')),
  },
  {
    path: '/access-log',
    label: 'Журнал доступов',
    subtitle: 'Вход, пароли, роли и отключение учётных записей.',
    permission: 'access_log.read',
    page: lazy(() => import('../features/access-log/AccessLogPage')),
  },
];

/** Разделы, на которые у пользователя есть право. */
export function useSections() {
  const { can } = useAuth();
  return SECTIONS.filter(({ permission }) => can(permission));
}
