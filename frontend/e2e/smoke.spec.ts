import { expect, test, type Page } from '@playwright/test';

const email = process.env.SMOKE_EMAIL ?? 'ops@qaitadan.local';
const password = process.env.SMOKE_PASSWORD ?? '';
if (!password) {
  throw new Error(
    'SMOKE_PASSWORD не задан: пароль демо-пользователей из infra/local/env/seed.env',
  );
}

const servicesList = (url: URL) => url.pathname === '/api/v1/catalog/services';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Главная' }),
  ).toBeVisible();
}

/** Кнопки профиля — в панели, которая открывается из шапки. */
const profile = (page: Page) =>
  page.getByRole('button', { name: /^Профиль: / });

/** Поиск по доске: с ним карточка не потеряется на следующих страницах. */
async function search(page: Page, text: string) {
  await page.getByLabel('Поиск по услугам').fill(text);
}

test('вход, услуга, обновление сессии и выход', async ({ page }) => {
  // Ошибка в консоли — тоже сбой: например, CSP заблокировал шрифт или скрипт
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    // Начала строки хватает, чтобы понять причину: data:-адреса бывают огромными
    if (message.type() === 'error')
      consoleErrors.push(message.text().slice(0, 200));
  });
  // 401 — штатные ответы: без сессии её проверка отвечает 401, а один отказ подставляет тест
  const isExpected = (text: string) =>
    text.includes('401') && text.includes('Unauthorized');

  await signIn(page);

  // Справочники открываются на первой вкладке
  await page
    .getByRole('navigation', { name: 'Разделы' })
    .getByRole('link', { name: 'Справочники' })
    .click();
  await expect(page).toHaveURL(/\/references\/services$/);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Услуги' }),
  ).toBeVisible();

  // Цена уходит строкой и показывается без потери точности
  const name = `Smoke ${String(Date.now())}`;
  await page.getByRole('button', { name: 'Добавить услугу' }).click();
  const form = page.getByRole('dialog', { name: 'Новая услуга' });
  await form.getByLabel('Название').fill(name);
  await form.getByLabel('Базовая стоимость').fill('125 000,50');
  await form.getByRole('button', { name: 'Сохранить' }).click();
  await expect(form).toBeHidden();
  await search(page, name);
  const card = page.locator('article', { hasText: name });
  await expect(card).toContainText(/125\s000,50/);

  // После перезагрузки токена в памяти нет: сессия восстанавливается по cookie
  await page.reload();
  await expect(profile(page)).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Услуги' }),
  ).toBeVisible();

  // Сервер отклонил токен: интерфейс обновляет сессию и повторяет запрос один раз
  let rejected = 0;
  await page.route(servicesList, async (route) => {
    if (route.request().method() !== 'GET' || rejected > 0) {
      await route.fallback();
      return;
    }
    rejected += 1;
    await route.fulfill({
      status: 401,
      json: {
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Токен истёк',
          details: null,
          requestId: 'smoke',
        },
      },
    });
  });
  const refreshed = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/auth/refresh' &&
      response.ok(),
  );
  await search(page, name);
  await refreshed;
  await expect(card).toBeVisible();
  expect(rejected).toBe(1);
  await page.unroute(servicesList);

  // Архив — через собственный диалог подтверждения
  await card.getByRole('button', { name: 'В архив' }).click();
  await page
    .getByRole('dialog', { name: 'Отправить в архив услугу?' })
    .getByRole('button', { name: 'В архив' })
    .click();
  await expect(card).toBeHidden();

  // Выход отзывает cookie: после перезагрузки снова страница входа
  await profile(page).click();
  await page.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();

  expect(consoleErrors.filter((text) => !isExpected(text))).toEqual([]);
});
