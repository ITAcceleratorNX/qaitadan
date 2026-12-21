import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

/**
 * Демо-профили seed. Пароли передаёт infra/test/ui.test.sh из infra/local/env/seed.env:
 * в коде и в командной строке их нет.
 */
const DEMO_PASSWORD = process.env.SMOKE_PASSWORD ?? '';
const ADMIN_PASSWORD = process.env.SMOKE_ADMIN_PASSWORD ?? '';

export type Profile = {
  /** Для имён снимков экрана */
  id: string;
  name: string;
  email: string;
  password: string;
};

export const PROFILES = {
  /** Опер. директор: полный демонстрационный доступ */
  ops: {
    id: 'ops',
    name: 'опер. директор',
    email: process.env.SMOKE_EMAIL ?? 'ops@qaitadan.local',
    password: DEMO_PASSWORD,
  },
  /** CEO: единственная демо-роль, которая готовит и активирует финансовый профиль */
  ceo: {
    id: 'ceo',
    name: 'CEO',
    email: 'ceo@qaitadan.local',
    password: DEMO_PASSWORD,
  },
  admin: {
    id: 'admin',
    name: 'администратор',
    email: 'admin@qaitadan.local',
    password: ADMIN_PASSWORD,
  },
  sales: {
    id: 'sales',
    name: 'РОП',
    email: 'sales@qaitadan.local',
    password: DEMO_PASSWORD,
  },
  lead: {
    id: 'lead',
    name: 'тимлид Adwave',
    email: 'lead@qaitadan.local',
    password: DEMO_PASSWORD,
  },
} satisfies Record<string, Profile>;

export const menu = (page: Page) =>
  page.getByRole('navigation', { name: 'Разделы' });

/** Заголовок шапки CRM. На странице входа своих h1 два, поэтому ищем только в шапке. */
export const title = (page: Page) =>
  page.locator('.topbar').getByRole('heading', { level: 1 });

/** Вход ведёт на Главную. */
export async function signIn(page: Page, { email, password }: Profile) {
  if (!password) {
    throw new Error(
      `Нет пароля для ${email}: запустите тесты через infra/test/ui.test.sh`,
    );
  }
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(title(page)).toHaveText('Главная');
}

/** Пароль показывается один раз, в окне, которое закрывается только кнопкой. */
export async function takePassword(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Одноразовый пароль' });
  const password = (await dialog.locator('code').textContent()) ?? '';
  await dialog
    .getByRole('button', { name: 'Пароль сохранён, закрыть' })
    .click();
  await expect(dialog).toBeHidden();
  expect(password).not.toBe('');
  return password;
}

/** Первый вход с одноразовым паролем и переход на Главную после смены. */
export async function setInitialPassword(
  page: Page,
  email: string,
  temporary: string,
) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль').fill(temporary);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(
    page.getByRole('heading', { name: 'Задайте свой пароль' }),
  ).toBeVisible();
  const own = `${randomUUID()} smoke phrase`;
  await page.getByLabel('Одноразовый пароль').fill(temporary);
  await page.getByLabel('Новый пароль', { exact: true }).fill(own);
  await page.getByLabel('Новый пароль ещё раз').fill(own);
  await page.getByRole('button', { name: 'Сменить пароль' }).click();
  await expect(title(page)).toHaveText('Главная');
}

/**
 * Ошибки консоли — тоже сбой: например, CSP заблокировал шрифт или скрипт.
 * 401 штатный: без сессии её проверка отвечает 401.
 */
/**
 * Ответ 404, который экран показывает как обычное состояние: расчётного месяца ещё нет
 * («За этот месяц начислений ещё нет»). Браузер всё равно пишет его в консоль.
 */
const EXPECTED_NOT_FOUND =
  /\/api\/v1\/finance\/accrual-periods\/\d{4}-\d{2}-01$/;

export function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // У сообщения о неудачном запросе адрес — сам запрос
    const url = message.location().url.split('?')[0] ?? '';
    if (message.text().includes('404') && EXPECTED_NOT_FOUND.test(url)) return;
    // Начала строки хватает, чтобы понять причину: data:-адреса бывают огромными
    errors.push(message.text().slice(0, 200));
  });
  return () =>
    errors.filter(
      (text) => !(text.includes('401') && text.includes('Unauthorized')),
    );
}

/**
 * Снимок экрана для отчёта и артефакта CI ui-screens: по нему видно вёрстку без запуска
 * стенда. Страницу входа не снимаем, а при сбое Playwright сохраняет свой контекст
 * в test-results — его в артефакт не выгружаем: там бывает введённый пароль.
 */
export const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}.png` });

/** Данные загрузились без ошибок: нет индикатора загрузки и сообщений об ошибке. */
export async function expectLoaded(page: Page) {
  await expect(page.getByText('Загрузка…')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
}

/** Вкладки справочников без ставок и нормативов: им нужны отдельные права. */
export const REFERENCE_TABS = [
  'Услуги',
  'Пакеты',
  'Направления',
  'Единицы работ',
  'Специализации',
];

/** Ссылки вкладок раздела. */
export const tabLinks = (page: Page, section: string) =>
  page
    .getByRole('navigation', { name: `Вкладки: ${section}` })
    .getByRole('link');
