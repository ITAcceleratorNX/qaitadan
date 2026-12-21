import { expect, test, type Page } from '@playwright/test';
import {
  PROFILES,
  expectLoaded,
  menu,
  shot,
  signIn,
  title,
  watchConsole,
} from './support';

/** Desktop по ТЗ (§4, §8): 1024 — навигация доступна, 1280 и 1440 — без наложений. */
const VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];

const PAGES = [
  // Главная — управленческий обзор: у опер. директора блок пролонгации есть всегда
  { name: 'home', path: '/', ready: 'Пролонгация' },
  { name: 'services', path: '/references/services', ready: 'Услуги' },
  { name: 'packages', path: '/references/packages', ready: 'Пакеты' },
  {
    name: 'directions',
    path: '/references/directions',
    ready: 'Направления',
  },
  {
    name: 'work-units',
    path: '/references/work-units',
    ready: 'Единицы работ',
  },
  {
    name: 'specializations',
    path: '/references/specializations',
    ready: 'Специализации',
  },
  { name: 'rates', path: '/references/rates', ready: 'Базовые ставки' },
  { name: 'norms', path: '/references/norms', ready: 'Нормативы' },
  { name: 'employees', path: '/team/employees', ready: 'Сотрудники' },
  {
    name: 'finance-accruals',
    path: '/finance/accruals',
    ready: 'Расчётный месяц',
  },
  {
    name: 'finance-economics',
    path: '/finance/economics',
    // Таблица или пустое состояние: «Направление» — фильтр, а не заголовок
    ready: /^(Экономика проектов|Договорных периодов нет)$/,
  },
  {
    name: 'finance-calendar',
    path: '/finance/calendar',
    ready: 'Исключения',
  },
  {
    name: 'finance-settings',
    path: '/finance/settings',
    ready: 'Профиль на дату',
  },
  { name: 'users', path: '/settings/users', ready: 'Пользователи' },
  // «Права» — заголовок редактора: экран готов, когда загружена выбранная роль
  { name: 'roles', path: '/settings/roles', ready: 'Права' },
  {
    name: 'access-log',
    path: '/settings/access-log',
    ready: 'Журнал доступов',
  },
];

/**
 * Ширина страницы больше окна: какие элементы её расширили. Элемент внутри панели с
 * прокруткой обрезан ею и не в счёт, а абсолютно позиционированный может из неё выйти.
 */
function sticksOut(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= width) return [];
    const outside = (element: Element) =>
      element.getBoundingClientRect().right > width + 0.5;
    const escapes = (element: Element) => {
      const parent = element.parentElement;
      if (!parent || !outside(element)) return false;
      const { position } = getComputedStyle(element);
      if (position === 'absolute' || position === 'fixed') return true;
      return (
        !outside(parent) && getComputedStyle(parent).overflowX === 'visible'
      );
    };
    return Array.from(document.querySelectorAll('body *'))
      .filter(escapes)
      .slice(0, 5)
      .map((element) => {
        const classes = Array.from(element.classList).map((name) => `.${name}`);
        const right = Math.round(element.getBoundingClientRect().right);
        return `${element.tagName.toLowerCase()}${classes.join('')} → ${String(right)} px`;
      });
  });
}

async function expectNoOverlap(page: Page) {
  const box = async (selector: ReturnType<Page['locator']>) => {
    const value = await selector.boundingBox();
    if (!value) throw new Error('Элемент не виден');
    return value;
  };
  const heading = await box(title(page));
  const actions = await box(
    page.getByRole('banner').locator('.topbar-actions'),
  );
  expect(heading.x + heading.width).toBeLessThanOrEqual(actions.x);

  const sidebar = await box(menu(page));
  const main = await box(page.getByRole('main'));
  expect(sidebar.x + sidebar.width).toBeLessThanOrEqual(main.x);
}

for (const viewport of VIEWPORTS) {
  test(`${String(viewport.width)} px: без прокрутки страницы и наложений, меню доступно`, async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await page.setViewportSize(viewport);
    await signIn(page, PROFILES.ops);

    for (const { name, path, ready } of PAGES) {
      await page.goto(path);
      // Экран готов: заголовок или таблица (у вкладок справочников заголовка нет)
      await expect(
        page
          .getByRole('heading', { name: ready })
          .or(page.getByRole('region', { name: ready }))
          .first(),
      ).toBeVisible();
      await expectLoaded(page);

      // Широкие таблицы прокручиваются внутри своей панели, а не всей страницей
      expect(
        await sticksOut(page),
        `${name}: горизонтальная прокрутка страницы`,
      ).toEqual([]);
      for (const link of await menu(page).getByRole('link').all()) {
        await expect(link).toBeInViewport();
      }
      await expectNoOverlap(page);
      await shot(page, `${String(viewport.width)}-${name}`);
    }

    // Карточка сотрудника: вкладки с широкими таблицами нормативов и оплаты
    await page.goto('/team/employees');
    await page.getByRole('link', { name: 'Тимур Касымов' }).click();
    for (const tab of ['Нормативы', 'Оплата']) {
      await page.getByRole('tab', { name: tab }).click();
      await expectLoaded(page);
      expect(
        await sticksOut(page),
        `карточка, ${tab}: горизонтальная прокрутка страницы`,
      ).toEqual([]);
      await expectNoOverlap(page);
    }
    await shot(page, `${String(viewport.width)}-employee-card`);

    // Панель профиля помещается в окно
    await page.getByRole('button', { name: /^Профиль: / }).click();
    await expect(
      page.getByRole('button', { name: 'Выйти', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await shot(page, `${String(viewport.width)}-profile`);
    await page.keyboard.press('Escape');

    // Свёрнутое меню: остаются иконки, переходы работают
    await page.getByRole('button', { name: 'Свернуть меню' }).click();
    await menu(page).getByRole('link', { name: 'Клиенты' }).click();
    await expect(title(page)).toHaveText('Клиенты');
    await shot(page, `${String(viewport.width)}-collapsed`);
    await page.getByRole('button', { name: 'Развернуть меню' }).click();
    expect(consoleErrors()).toEqual([]);
  });
}
