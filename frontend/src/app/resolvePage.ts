import { tabAllowed, type Allows } from './allows';
import { SECTIONS, type Section, type Tab } from './sections';

export const tabPath = (section: Section, tab: Tab) =>
  `${section.path}/${tab.slug}`;

/** Что показать по адресу. Меню, шапка и рабочая область решают это одинаково. */
export type PageMatch =
  | { kind: 'page'; section: Section; tab?: Tab; recordId?: string }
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

/** Id записи в адресе: UUID и коды из латиницы, цифр, «-» и «_». */
const RECORD_ID = /^[\w-]{1,64}$/;

export function resolvePage(pathname: string, allows: Allows): PageMatch {
  const path =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname;
  const section = findSection(path);
  if (!section) return { kind: 'not-found' };
  const rest = path.slice(section.path.length);

  if (!section.tabs) {
    // `/раздел/<id>` — карточка записи, если она у раздела есть
    const [, recordId, ...extra] = rest.split('/');
    if (
      rest !== '' &&
      (!section.detail ||
        recordId === undefined ||
        extra.length > 0 ||
        !RECORD_ID.test(recordId))
    )
      return { kind: 'not-found' };
    if (!allows(section.anyOf)) return { kind: 'forbidden' };
    return recordId === undefined
      ? { kind: 'page', section }
      : { kind: 'page', section, recordId };
  }

  const open = section.tabs.filter((tab) => tabAllowed(tab, allows));
  const [first] = open;
  if (!first) return { kind: 'forbidden' };
  if (rest === '') return { kind: 'redirect', to: tabPath(section, first) };

  // `/вкладка` или `/вкладка/<id>` — карточка, если у вкладки она есть
  const [, slug, recordId, ...extra] = rest.split('/');
  const tab = section.tabs.find((candidate) => candidate.slug === slug);
  if (!tab || extra.length > 0) return { kind: 'not-found' };
  if (recordId !== undefined && (!tab.detail || !RECORD_ID.test(recordId)))
    return { kind: 'not-found' };
  if (!open.includes(tab)) return { kind: 'forbidden' };
  const page = {
    kind: 'page' as const,
    section: { ...section, tabs: open },
    tab,
  };
  return recordId === undefined ? page : { ...page, recordId };
}
