import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  PROFILES,
  menu,
  signIn,
  title,
  watchConsole,
  type Profile,
} from './support';

/**
 * Сценарии 6, 7 и 10 раздела 9 CRM_GUIDE. Роли в форме пользователя приходят из
 * GET /roles и выдаются по id, направления выбирают только у ролей «по назначению».
 */

async function openAs(browser: Browser, profile: Profile) {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, profile);
  return page;
}

async function openUsers(page: Page) {
  await page.goto('/settings/users');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Пользователи' }),
  ).toBeVisible();
}

/** Роль и её направление: у ролей «по назначению» без направления не сохранить. */
async function pickRole(form: ReturnType<Page['getByRole']>, role: string) {
  await form.getByRole('checkbox', { name: new RegExp(`^${role}`) }).check();
  await form
    .getByRole('group', { name: `Направления роли «${role}»` })
    .getByRole('checkbox', { name: 'Qaitadan' })
    .check();
}

/** Пароль показывается один раз, в окне, которое закрывается только кнопкой. */
async function takePassword(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Одноразовый пароль' });
  const password = (await dialog.locator('code').textContent()) ?? '';
  await dialog
    .getByRole('button', { name: 'Пароль сохранён, закрыть' })
    .click();
  await expect(dialog).toBeHidden();
  expect(password).not.toBe('');
  return password;
}

test('пользователь и роли: создать, войти, выдать роль уровня MANAGEMENT, журнал', async ({
  browser,
}) => {
  const stamp = String(Date.now());
  const fullName = `Исполнитель Smoke ${stamp}`;
  // Демо-домен: seed не примет базу с «чужими» адресами за настоящую (demo-guards.ts)
  const email = `performer-${stamp}@qaitadan.local`;

  // 6. Администратор создаёт исполнителя; роли уровня MANAGEMENT ему недоступны
  const admin = await openAs(browser, PROFILES.admin);
  const adminErrors = watchConsole(admin);
  await openUsers(admin);
  await admin.getByRole('button', { name: 'Добавить пользователя' }).click();
  const form = admin.getByRole('dialog', { name: 'Новый пользователь CRM' });
  await form.getByLabel('ФИО').fill(fullName);
  await form.getByLabel('Email').fill(email);
  await expect(
    form.getByRole('checkbox', { name: /^Финансист/ }),
  ).toBeDisabled();
  await expect(form).toContainText('Управляют CEO и операционный директор');
  // Архивную роль не выдать: в списке её нет
  await expect(
    form.getByRole('checkbox', { name: /^Менеджер по продажам/ }),
  ).toHaveCount(0);
  await pickRole(form, 'Исполнитель');
  await form.getByRole('button', { name: 'Создать' }).click();
  const temporary = await takePassword(admin);
  expect(adminErrors()).toEqual([]);

  // Исполнитель входит с одноразовым паролем и задаёт свой
  const performer = await (await browser.newContext()).newPage();
  await performer.goto('/login');
  await performer.getByLabel('Email').fill(email);
  await performer.getByLabel('Пароль').fill(temporary);
  await performer.getByRole('button', { name: 'Войти' }).click();
  await expect(
    performer.getByRole('heading', { name: 'Задайте свой пароль' }),
  ).toBeVisible();
  const own = `${randomUUID()} smoke phrase`;
  await performer.getByLabel('Одноразовый пароль').fill(temporary);
  await performer.getByLabel('Новый пароль', { exact: true }).fill(own);
  await performer.getByLabel('Новый пароль ещё раз').fill(own);
  await performer.getByRole('button', { name: 'Сменить пароль' }).click();
  await expect(title(performer)).toHaveText('Главная');
  await expect(
    menu(performer).getByRole('link', { name: 'Задачи' }),
  ).toBeVisible();
  await expect(
    menu(performer).getByRole('link', { name: 'Продажи' }),
  ).toHaveCount(0);

  // 7. Опер. директор обычной учётной записью не управляет, но выдаёт ей роль РОП
  const ops = await openAs(browser, PROFILES.ops);
  const opsErrors = watchConsole(ops);
  await openUsers(ops);
  const row = ops.getByRole('row', { name: new RegExp(fullName) });
  await expect(
    row.getByRole('button', { name: 'Сбросить пароль' }),
  ).toHaveCount(0);
  await row.getByRole('button', { name: 'Изменить роли' }).click();
  const roles = ops.getByRole('dialog', { name: `Роли: ${fullName}` });
  await pickRole(roles, 'РОП');
  await expect(roles).toContainText('Эта роль открывает доступ к деньгам');
  await roles.getByRole('button', { name: 'Сохранить' }).click();
  await takePassword(ops);

  // Уровень повысился: пароль и сессии исполнителя сброшены
  await performer.reload();
  await expect(performer).toHaveURL(/\/login/);

  // 10. Журнал доступов показывает изменение ролей с направлениями
  await ops.goto('/settings/access-log');
  await ops.getByRole('button', { name: 'Пользователь' }).click();
  await ops.getByRole('option', { name: fullName }).click();
  await expect(ops.getByText(/^Роли: Исполнитель: Qaitadan → /)).toContainText(
    'РОП: Qaitadan',
  );
  expect(opsErrors()).toEqual([]);
});
