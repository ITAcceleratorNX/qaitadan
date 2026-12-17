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

  it('превышение доли роли называет дату и свободную долю', () => {
    const exceeded = (details: unknown) =>
      errorMessage(
        new ApiError(
          'ASSIGNMENT_SHARE_EXCEEDED',
          'Сумма долей по роли превышает 100 %',
          409,
          details,
        ),
      );
    expect(
      exceeded({
        field: 'sharePercent',
        from: '2026-12-01',
        to: null,
        available: '0',
      }),
    ).toBe(
      'Сумма долей по роли превысит 100 %: с 01.12.2026 свободно 0 %. Уменьшите долю или измените даты',
    );
    expect(
      exceeded({ from: '2026-11-25', to: '2026-12-01', available: '40' }),
    ).toMatch(/с 25\.11\.2026 по 01\.12\.2026 свободно 40 %/);
    expect(exceeded(null)).toBe('Сумма долей по роли превышает 100 %');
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
