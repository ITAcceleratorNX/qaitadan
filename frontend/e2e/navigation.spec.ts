import { expect, test, type Page } from '@playwright/test';
import {
  PROFILES,
  REFERENCE_TABS,
  expectLoaded,
  menu,
  shot,
  signIn,
  tabLinks,
  title,
  watchConsole,
  type Profile,
} from './support';

type SectionCheck = { label: string; path: string; tabs?: string[] };

const PROJECT_TABS = [
  'Проекты',
  'Ожидают запуска',
  'Подбор команды',
  'Пролонгация',
];
/** Разделы без вкладок, у которых уже есть страница */
const BUILT = ['/', '/sales', '/clients', '/tasks', '/calendar', '/documents'];

/** Меню CRM (§3 ТЗ): адрес раздела с вкладками — его первая вкладка. */
const SECTIONS: SectionCheck[] = [
  { label: 'Главная', path: '/' },
  { label: 'Продажи', path: '/sales' },
  { label: 'Клиенты', path: '/clients' },
  { label: 'Проекты', path: '/projects/list', tabs: PROJECT_TABS },
  { label: 'Задачи', path: '/tasks' },
  {
    label: 'Команда',
    path: '/team/employees',
    tabs: ['Сотрудники', 'Загрузка'],
  },
  { label: 'Календарь', path: '/calendar' },
  { label: 'Документы', path: '/documents' },
  {
    label: 'Финансы',
    path: '/finance/overview',
    tabs: [
      'Обзор',
      'Начисления',
      'Экономика проектов',
      'Производственный календарь',
      'Финансовые настройки',
    ],
  },
  {
    label: 'Справочники',
    path: '/references/services',
    tabs: [...REFERENCE_TABS, 'Ставки', 'Нормативы'],
  },
  {
    label: 'Настройки',
    path: '/settings/users',
    tabs: ['Пользователи', 'Роли', 'Журнал доступов'],
  },
];

const pathname = (page: Page) => new URL(page.url()).pathname;

async function openSection(page: Page, { label, path }: SectionCheck) {
  await menu(page).getByRole('link', { name: label, exact: true }).click();
  await expect.poll(() => pathname(page)).toBe(path);
  await expect(title(page)).toHaveText(label);
  await expect(
    menu(page).getByRole('link', { name: label, exact: true }),
  ).toHaveAttribute('aria-current', 'page');
}

test('все 11 разделов и вкладки, обновление страницы, «Назад» и «Вперёд», 404', async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page, PROFILES.ops);
  await expect(menu(page).getByRole('link')).toHaveText(
    SECTIONS.map(({ label }) => label),
  );

  for (const section of SECTIONS) {
    await openSection(page, section);
    if (!section.tabs && !BUILT.includes(section.path)) {
      await expect(
        page.getByRole('heading', { name: 'Раздел в разработке' }),
      ).toBeVisible();
    }
    for (const tab of section.tabs ?? []) {
      await tabLinks(page, section.label)
        .getByText(tab, { exact: true })
        .click();
      await expect(
        page.getByRole('heading', { level: 2, name: tab }),
      ).toBeVisible();
      await expectLoaded(page);
    }
  }

  // Обновление открывает ту же вкладку: сессия восстанавливается по cookie
  await page.reload();
  await expect(title(page)).toHaveText('Настройки');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Журнал доступов' }),
  ).toBeVisible();

  // История браузера: назад — на прежнюю вкладку, вперёд — обратно
  await page.goBack();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Роли' }),
  ).toBeVisible();
  await page.goForward();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Журнал доступов' }),
  ).toBeVisible();

  // Прямая ссылка на несуществующую страницу и прежний адрес справочников
  for (const path of ['/no-such-page', '/directories/services']) {
    await page.goto(path);
    await expect(title(page)).toHaveText('Ошибка 404');
    await expect(
      page.getByRole('heading', { name: 'Страница не найдена' }),
    ).toBeVisible();
  }
  await shot(page, '404');
  await page.getByRole('link', { name: 'На главную' }).click();
  await expect(title(page)).toHaveText('Главная');

  expect(consoleErrors()).toEqual([]);
});

/** Демо-каталог seed: что видно в каждом направлении (backend/prisma/demo-catalog.ts). */
const BY_DIRECTION = [
  {
    path: '/references/services',
    shown: {
      Qaitadan: ['SMM-ведение'],
      Adwave: ['SMM-ведение', 'Таргетированная реклама'],
    },
    hidden: { Qaitadan: ['Таргетированная реклама'], Adwave: [] },
  },
  {
    path: '/references/packages',
    shown: { Qaitadan: ['Старт SMM'], Adwave: ['Старт Adwave'] },
    hidden: { Qaitadan: ['Старт Adwave'], Adwave: ['Старт SMM'] },
  },
] as const;

test('направления: метки и фильтр Qaitadan, Adwave и все направления', async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page, PROFILES.ops);
  const card = (name: string) =>
    page.getByRole('heading', { level: 4, name, exact: true });
  const choose = async (direction: string) => {
    await page.getByRole('button', { name: 'Направление' }).click();
    await page.getByRole('option', { name: direction }).click();
  };

  for (const { path, shown, hidden } of BY_DIRECTION) {
    await page.goto(path);
    await expectLoaded(page);
    for (const direction of ['Qaitadan', 'Adwave'] as const) {
      await choose(direction);
      for (const name of shown[direction])
        await expect(card(name)).toBeVisible();
      for (const name of hidden[direction])
        await expect(card(name)).toHaveCount(0);
    }
    await shot(page, `direction-${path.split('/').at(-1) ?? ''}-adwave`);
    // Все направления: видно записи обоих
    await choose('Все направления');
    for (const name of [...shown.Qaitadan, ...shown.Adwave]) {
      await expect(card(name)).toBeVisible();
    }
  }
  // Метка направления на карточке — из справочника направлений
  await expect(
    page
      .locator('article')
      .filter({ has: card('Старт Adwave') })
      .getByText('Adwave', { exact: true }),
  ).toBeVisible();

  expect(consoleErrors()).toEqual([]);
});

type Expectation = {
  profile: Profile;
  menu: string[];
  /** Прямая ссылка в раздел, которого нет в меню */
  closed: string;
  /** Что ещё проверить: спрятанные поля и действия */
  check?: (page: Page) => Promise<void>;
};

const EXPECTATIONS: Expectation[] = [
  {
    profile: PROFILES.admin,
    menu: ['Главная', 'Команда', 'Справочники', 'Настройки'],
    closed: '/sales',
    check: async (page) => {
      // Без employees.contacts.read и employees.write: ни контактов, ни правки
      await page.goto('/team/employees');
      await expect(
        page.getByRole('heading', { level: 2, name: 'Сотрудники' }),
      ).toBeVisible();
      await expectLoaded(page);
      await expect(
        page.getByRole('columnheader', { name: 'Сотрудник' }),
      ).toBeVisible();
      await expect(
        page.getByRole('columnheader', { name: 'Контакты' }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'Добавить сотрудника' }),
      ).toHaveCount(0);
      // Каталог только для чтения
      await page.goto('/references/services');
      await expect(page.locator('article').first()).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Добавить услугу' }),
      ).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Изменить' })).toHaveCount(
        0,
      );
    },
  },
  {
    profile: PROFILES.sales,
    menu: [
      'Главная',
      'Продажи',
      'Клиенты',
      'Задачи',
      'Команда',
      'Документы',
      'Финансы',
      'Справочники',
    ],
    closed: '/projects',
    check: async (page) => {
      // Право на собственную компенсацию не открывает ставки ролей
      await page.goto('/references/services');
      await expect(tabLinks(page, 'Справочники')).toHaveText(REFERENCE_TABS);
      await page.goto('/references/rates');
      await expect(title(page)).toHaveText('Ошибка 403');
    },
  },
  {
    profile: PROFILES.lead,
    menu: [
      'Главная',
      'Клиенты',
      'Проекты',
      'Задачи',
      'Команда',
      'Календарь',
      'Документы',
      'Справочники',
    ],
    closed: '/settings/users',
    check: async (page) => {
      // Своя команда: отбор по ней есть, направление одно — выбирать нечего
      await page.goto('/team/employees');
      await expect(page.getByLabel('Моя команда')).toBeVisible();
      await expect(page.getByRole('banner').getByText('Adwave')).toBeVisible();
    },
  },
];

for (const { profile, menu: items, closed, check } of EXPECTATIONS) {
  test(`${profile.name}: меню по правам, прямая ссылка в закрытый раздел — 403`, async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await signIn(page, profile);
    await expect(menu(page).getByRole('link')).toHaveText(items);
    await expectLoaded(page);
    await shot(page, `menu-${profile.id}`);

    await page.goto(closed);
    await expect(title(page)).toHaveText('Ошибка 403');
    await expect(
      page.getByRole('heading', { name: 'Нет доступа к разделу' }),
    ).toBeVisible();
    await shot(page, `403-${profile.id}`);

    await check?.(page);
    expect(consoleErrors()).toEqual([]);
  });
}
