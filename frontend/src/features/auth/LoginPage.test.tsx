import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { sessionWith, renderWithProviders } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';
import { LoginPage } from './LoginPage';

function renderLogin() {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/directories" element={<h1>Справочники</h1>} />
    </Routes>,
    { route: '/login' },
  );
}

describe('LoginPage', () => {
  it('подсказывает, что поля не заполнены, и не идёт на сервер', async () => {
    const { user } = renderLogin();
    await user.click(await screen.findByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Введите email')).toBeInTheDocument();
    expect(screen.getByText('Введите пароль')).toBeInTheDocument();
  });

  it('показывает ответ сервера на неверный пароль', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        fail(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль'),
      ),
    );
    const { user } = renderLogin();
    await user.type(
      await screen.findByLabelText('Email'),
      'tester@qaitadan.local',
    );
    await user.type(screen.getByLabelText('Пароль'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Неверный email или пароль',
    );
  });

  it('после входа открывает справочники', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        body = await request.json();
        return ok(sessionWith(['catalog.read']));
      }),
    );
    const { user } = renderLogin();
    await user.type(
      await screen.findByLabelText('Email'),
      'tester@qaitadan.local',
    );
    await user.type(screen.getByLabelText('Пароль'), 'test-password');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(
      await screen.findByRole('heading', { name: 'Справочники' }),
    ).toBeInTheDocument();
    expect(body).toEqual({
      email: 'tester@qaitadan.local',
      password: 'test-password',
    });
  });
});
