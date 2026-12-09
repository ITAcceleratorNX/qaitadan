import { useAuth } from '../features/auth/AuthContext';
import { SECTIONS, type Grant, type Need, type Section } from './sections';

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

/** Проверка прав текущего пользователя для меню и маршрутов. */
export function useAllows(): Allows {
  const { user } = useAuth();
  return allowsWith(user?.grants ?? []);
}
