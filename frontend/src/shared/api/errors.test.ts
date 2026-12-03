import {
  ApiError,
  NetworkError,
  errorFromResponse,
  errorMessage,
} from './errors';

const envelope = (status: number, code: string, message: string) =>
  new Response(
    JSON.stringify({
      success: false,
      error: { code, message, details: null, requestId: 'req-42' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );

describe('errors', () => {
  it('читает код, текст и requestId из ответа backend', async () => {
    const error = await errorFromResponse(
      envelope(409, 'VERSION_CONFLICT', 'Карточку уже изменили'),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      code: 'VERSION_CONFLICT',
      status: 409,
      requestId: 'req-42',
    });
  });

  it('ответ не от backend (прокси, HTML) — сервис недоступен', async () => {
    const error = await errorFromResponse(
      new Response('<html>Bad gateway</html>', {
        status: 502,
        headers: { 'X-Request-Id': 'req-proxy' },
      }),
    );
    expect(error).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      requestId: 'req-proxy',
    });
  });

  it('к ошибке сервера добавляет код для поиска в журнале', async () => {
    const error = await errorFromResponse(
      envelope(500, 'INTERNAL_ERROR', 'Internal server error'),
    );
    expect(errorMessage(error)).toMatch(/Код ошибки: req-42$/);
  });

  it('ошибку пользователя показывает текстом backend, без кода', async () => {
    const error = await errorFromResponse(
      envelope(409, 'VERSION_CONFLICT', 'Карточку уже изменили'),
    );
    expect(errorMessage(error)).toBe('Карточку уже изменили');
  });

  it('сбой сети и неизвестная ошибка — по-русски', () => {
    expect(errorMessage(new NetworkError())).toMatch(/сервер|сет/i);
    expect(errorMessage(new TypeError('x is undefined'))).toBe(
      'Что-то пошло не так. Обновите страницу и повторите',
    );
  });
});
