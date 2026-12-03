import { API, HttpResponse, fail, http, ok, server } from '../../test/server';
import { api, unwrap } from './client';
import { ApiError, NetworkError } from './errors';
import { onForbidden, onSessionLost, setAccessToken } from './session';

const session = (accessToken: string) => ({
  accessToken,
  user: { id: 'u1' },
});

const me = () => unwrap(api.GET('/api/v1/auth/me'));

describe('session', () => {
  it('подставляет access-токен', async () => {
    setAccessToken('token-1');
    server.use(
      http.get(`${API}/auth/me`, ({ request }) =>
        request.headers.get('Authorization') === 'Bearer token-1'
          ? ok({ id: 'u1' })
          : fail(401, 'UNAUTHORIZED', 'Нет токена'),
      ),
    );
    await expect(me()).resolves.toEqual({ id: 'u1' });
  });

  it('при 401 обновляет сессию один раз и повторяет запрос', async () => {
    setAccessToken('expired');
    let refreshes = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshes += 1;
        return ok(session('fresh'));
      }),
      http.get(`${API}/auth/me`, ({ request }) =>
        request.headers.get('Authorization') === 'Bearer fresh'
          ? ok({ id: 'u1' })
          : fail(401, 'UNAUTHORIZED', 'Токен истёк'),
      ),
    );

    // Два запроса одновременно ждут одно обновление
    await expect(Promise.all([me(), me()])).resolves.toEqual([
      { id: 'u1' },
      { id: 'u1' },
    ]);
    expect(refreshes).toBe(1);
  });

  it('если обновить сессию нельзя, сообщает о выходе', async () => {
    setAccessToken('expired');
    const lost = vi.fn();
    onSessionLost(lost);
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        fail(401, 'UNAUTHORIZED', 'Сессия завершена'),
      ),
      http.get(`${API}/auth/me`, () =>
        fail(401, 'UNAUTHORIZED', 'Токен истёк'),
      ),
    );

    await expect(me()).rejects.toBeInstanceOf(ApiError);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('сбой сети — NetworkError, а не выход', async () => {
    setAccessToken('token-1');
    const lost = vi.fn();
    onSessionLost(lost);
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.error()));

    await expect(me()).rejects.toBeInstanceOf(NetworkError);
    expect(lost).not.toHaveBeenCalled();
  });

  it('при 403 сообщает, что права могли измениться', async () => {
    setAccessToken('token-1');
    const forbidden = vi.fn();
    onForbidden(forbidden);
    server.use(
      http.get(`${API}/catalog/services`, () =>
        fail(403, 'FORBIDDEN', 'Недостаточно прав'),
      ),
      http.get(`${API}/auth/me`, () =>
        fail(403, 'FORBIDDEN', 'Недостаточно прав'),
      ),
    );

    await expect(
      unwrap(api.GET('/api/v1/catalog/services')),
    ).rejects.toBeInstanceOf(ApiError);
    expect(forbidden).toHaveBeenCalledTimes(1);

    // Ответ на сам запрос прав не сообщается: иначе перечитывание прав зациклится
    await expect(me()).rejects.toBeInstanceOf(ApiError);
    expect(forbidden).toHaveBeenCalledTimes(1);
    onForbidden(() => undefined);
  });
});
