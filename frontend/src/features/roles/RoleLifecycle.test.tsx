import { screen, within } from '@testing-library/react';
import type { RoleResponse } from '../../shared/api/schema';
import {
  ADMIN,
  CEO,
  MANAGER,
  NO_CHANGES,
  REASON,
  renderRolesPage,
  serveRoles,
} from '../../test/roles';
import { API, http, ok, server } from '../../test/server';

describe('RolesPage: создание и архив', () => {
  it('новая роль по образцу другой: черновик, предпросмотр и создание', async () => {
    const { roles, sent } = serveRoles([ADMIN, MANAGER]);
    const created: RoleResponse = {
      ...MANAGER,
      id: '00000000-0000-4000-8000-0000000000c2',
      name: 'Таргетолог',
      description: 'Ведёт рекламу',
      version: 1,
    };
    server.use(
      http.post(`${API}/roles/preview`, async ({ request }) => {
        sent.preview = await request.json();
        return ok({
          ...NO_CHANGES,
          level: { from: null, to: 'STANDARD' },
          grants: { added: MANAGER.grants, changed: [], removed: [] },
          directionMode: { from: null, to: 'ALL' },
        });
      }),
      http.post(`${API}/roles`, async ({ request }) => {
        sent.create = await request.json();
        roles.set(created.id, created);
        return ok(created, 201);
      }),
    );
    const { user } = renderRolesPage(CEO);

    await user.click(await screen.findByRole('button', { name: 'Новая роль' }));
    const modal = screen.getByRole('dialog', { name: 'Новая роль' });
    await user.type(within(modal).getByLabelText(/Название/), 'Таргетолог');
    await user.click(
      within(modal).getByRole('button', { name: 'Скопировать права из' }),
    );
    await user.click(screen.getByRole('option', { name: 'Аккаунт-менеджер' }));
    await user.click(within(modal).getByRole('button', { name: 'Создать' }));

    const editor = await screen.findByRole('region', { name: 'Редактор роли' });
    expect(
      await within(editor).findByText('Новая роль, ещё не сохранена'),
    ).toBeInTheDocument();
    expect(screen.getByText('Новая, не сохранена')).toBeInTheDocument();
    const description = within(editor).getByLabelText(/Для чего роль/);
    expect(description).toHaveValue('На основе роли «Аккаунт-менеджер»');
    await user.clear(description);
    await user.type(description, 'Ведёт рекламу');

    await user.click(within(editor).getByRole('button', { name: 'Сохранить' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Сохранить роль «Таргетолог»?',
    });
    expect(
      await within(dialog).findByText('Клиенты: только чтение, все записи'),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Основание/), REASON);
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      await screen.findByText(/Роль «Таргетолог» сохранена/),
    ).toBeInTheDocument();
    expect(sent.create).toEqual({
      name: 'Таргетолог',
      description: 'Ведёт рекламу',
      directionMode: 'ALL',
      directionIds: null,
      grants: MANAGER.grants,
      reason: REASON,
    });
    expect(
      await within(screen.getByRole('region', { name: 'Все роли' })).findByRole(
        'button',
        { name: /Таргетолог/ },
      ),
    ).toHaveAttribute('aria-current', 'true');
  });

  it('роль в архив — с основанием', async () => {
    const { roles, sent } = serveRoles([ADMIN, MANAGER]);
    server.use(
      http.post(`${API}/roles/:id/archive`, async ({ request }) => {
        sent.archive = await request.json();
        const archived = { ...MANAGER, isActive: false, version: 4 };
        roles.set(archived.id, archived);
        return ok(archived);
      }),
    );
    const { user } = renderRolesPage(CEO);

    const editor = await screen.findByRole('region', { name: 'Редактор роли' });
    await user.click(
      await within(editor).findByRole('button', { name: 'В архив' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Роль «Аккаунт-менеджер» в архив?',
    });
    await user.type(within(dialog).getByLabelText(/Основание/), REASON);
    await user.click(within(dialog).getByRole('button', { name: 'В архив' }));

    expect(
      await screen.findByText(/Роль «Аккаунт-менеджер» в архиве/),
    ).toBeInTheDocument();
    expect(sent.archive).toEqual({ reason: REASON });
    // Новая версия роли: редактор начинается заново с сохранённых значений
    expect(
      await screen.findByRole('button', { name: 'Восстановить' }),
    ).toBeInTheDocument();
  });
});
