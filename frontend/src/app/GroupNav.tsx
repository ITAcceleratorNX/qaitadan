import { Link, useSearchParams } from 'react-router-dom';
import { useReferences } from '../features/references/ReferencesContext';
import { tabPath } from './resolvePage';
import type { Section, Tab, TabGroup } from './sections';

export type MenuTab = {
  label: string;
  description: string;
  tabs: readonly [Tab, ...Tab[]];
};

/** Пункты меню раздела: вкладки одной группы — один пункт, он открывает первую доступную. */
export function menuTabs({ tabs = [] }: Pick<Section, 'tabs'>): MenuTab[] {
  const items: MenuTab[] = [];
  for (const tab of tabs) {
    const { label, description } = tab.group ?? tab;
    const at = tab.group
      ? items.findIndex(({ tabs: [first] }) => first.group?.label === label)
      : -1;
    const known = items[at];
    if (known) items[at] = { ...known, tabs: [...known.tabs, tab] };
    else items.push({ label, description, tabs: [tab] });
  }
  return items;
}

/** Выбор внутри пункта меню: сначала направление, затем шаг работы. Месяц переходит с собой. */
export function GroupNav({
  section,
  current,
}: {
  section: Section;
  current: Tab;
}) {
  const [params] = useSearchParams();
  const { ownDirections } = useReferences();
  const { group } = current;
  if (!group?.choice) return null;
  const own = (section.tabs ?? []).filter(
    (tab) => tab.group?.label === group.label,
  );
  const views = own.filter((tab) => tab.group?.choice === group.choice);
  const choices = own.filter(
    (tab, index) =>
      own.findIndex((t) => t.group?.choice === tab.group?.choice) === index,
  );
  // Направлений Production может быть несколько: тогда общее слово, выбор — на странице
  const nameOf = ({ choice, pays }: TabGroup) => {
    const named = ownDirections.filter(
      (d) => pays && d.adwavePay === (pays === 'ADWAVE'),
    );
    return named.length === 1 ? named[0]?.name : choice;
  };
  const link = (tab: Tab, keys: readonly string[]) => {
    const kept = new URLSearchParams(
      keys.flatMap((key) => {
        const value = params.get(key);
        return value ? [[key, value]] : [];
      }),
    ).toString();
    return `${tabPath(section, tab)}${kept && `?${kept}`}`;
  };
  return (
    <>
      {choices.length > 1 && (
        <nav className="direction-switch" aria-label={group.label}>
          {choices.map((tab) => {
            const active = tab.group?.choice === group.choice;
            return (
              <Link
                key={tab.slug}
                to={link(tab, ['month'])}
                className={active ? 'is-active' : undefined}
                aria-current={active ? 'page' : undefined}
              >
                {tab.group && nameOf(tab.group)}
              </Link>
            );
          })}
        </nav>
      )}
      {views.length > 1 && (
        <nav
          className="section-tabs record-tabs"
          aria-label={`${group.label}: ${nameOf(group) ?? ''}`}
        >
          {views.map((tab) => {
            const active = tab.slug === current.slug;
            return (
              <Link
                key={tab.slug}
                to={link(tab, ['month', 'direction'])}
                className={`section-tab${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {tab.group?.view}
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
