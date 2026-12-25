import type { ComponentType, LazyExoticComponent } from 'react';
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

/** Несколько вкладок под одним пунктом меню: адреса и права у каждой свои. */
export type TabGroup = {
  label: string;
  description: string;
  /** Кнопка над страницей: «AdWave», «Production». Не задана — страница рисует выбор сама */
  choice?: string;
  /** Выбор — направление: вместо `choice` показано его название из справочника */
  pays?: 'ADWAVE' | 'PRODUCTION';
  /** Шаг внутри выбора: «Расчёт», «Ведомости» */
  view?: string;
};

/** Вкладка раздела: свой адрес, своё право и своя страница. */
export type Tab = {
  slug: string;
  group?: TabGroup;
  label: string;
  description: string;
  /** Вкладка видна, если есть хотя бы одно из прав */
  anyOf: readonly Need[];
  /** Право, без которого вкладка закрыта, даже если есть одно из `anyOf` */
  requires?: Need;
  page?: Page;
  /** Карточка записи `<раздел>/<вкладка>/<id>`; id она берёт из useRecordId(). */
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
  /** Карточка записи `<раздел>/<id>` у раздела без вкладок */
  detail?: Page;
  tabs?: readonly Tab[];
};
