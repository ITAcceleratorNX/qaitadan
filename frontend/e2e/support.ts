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

/**
 * Ошибки консоли — тоже сбой: например, CSP заблокировал шрифт или скрипт.
 * 401 штатный: без сессии её проверка отвечает 401.
 */
export function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (message) => {
    // Начала строки хватает, чтобы понять причину: data:-адреса бывают огромными
    if (message.type() === 'error') errors.push(message.text().slice(0, 200));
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
