import { expect, test } from '@playwright/test';
import {
  PROFILES,
  expectLoaded,
  shot,
  signIn,
  title,
  watchConsole,
} from './support';

/**
 * Финансы (ТЗ финансов §7–§8) на демо-стенде, только чтение: стенд не меняется.
 * Опер. директор видит начисления, предпросмотр расчёта, экономику и календарь, но не
 * подтверждает месяц; РОП — только свои начисления, без экономики проектов.
 */
test('опер. директор: начисления, предпросмотр без записи, экономика и календарь', async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page, PROFILES.ops);

  await page.goto('/finance/accruals');
  await expect(title(page)).toHaveText('Финансы');
  const panel = page.getByRole('region', { name: /Расчётный месяц/ });
  await expect(panel).toBeVisible();
  await expectLoaded(page);
  // Подтверждение и закрытие месяца по умолчанию не выданы никому
  await expect(
    panel.getByRole('button', { name: 'Подтвердить месяц' }),
  ).toHaveCount(0);
  await panel.getByRole('button', { name: 'Предпросмотр расчёта' }).click();
  const preview = page.getByRole('dialog', { name: /Предпросмотр/ });
  await expect(preview).toBeVisible();
  await shot(page, 'finance-preview');
  // Окно закрывается без расчёта: стенд остаётся прежним
  // «Закрыть» внизу окна; у крестика в шапке — «Закрыть окно»
  await preview.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(preview).toHaveCount(0);
  await shot(page, 'finance-accruals');

  await page.goto('/finance/economics');
  await expect(
    page
      .getByRole('region', { name: 'Экономика проектов' })
      .or(page.getByRole('heading', { name: 'Договорных периодов нет' })),
  ).toBeVisible();
  await expectLoaded(page);
  await shot(page, 'finance-economics');

  // Демо-календарь 2026: прошедшие месяцы подтверждены, праздники — исключения
  await page.goto('/finance/calendar');
  await page.getByRole('button', { name: 'Год' }).click();
  await page.getByRole('option', { name: '2026' }).click();
  await expect(
    page
      .getByRole('region', { name: 'Исключения' })
      .getByText('Наурыз мейрамы'),
  ).toHaveCount(3);
  await expect(
    page.getByRole('region', { name: 'Месяцы' }).getByText(/^Подтверждён /),
  ).toHaveCount(11);
  await expect(
    page.getByRole('button', { name: 'Добавить исключение' }),
  ).toHaveCount(0);
  await expectLoaded(page);
  await shot(page, 'finance-calendar');

  expect(consoleErrors()).toEqual([]);
});

test('РОП: свои начисления есть, экономики проектов нет', async ({ page }) => {
  await signIn(page, PROFILES.sales);
  await page.goto('/finance/accruals');
  await expect(
    page.getByRole('region', { name: /Расчётный месяц/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Предпросмотр расчёта' }),
  ).toHaveCount(0);
  await page.goto('/finance/economics');
  await expect(title(page)).toHaveText('Ошибка 403');
});
