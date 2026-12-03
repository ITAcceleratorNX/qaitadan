import { render, screen } from '@testing-library/react';
import { ApiError } from '../api/errors';
import { ErrorBoundary } from './ErrorBoundary';

function Broken({ error }: { error: unknown }): never {
  throw error;
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    // React и сама граница пишут ошибку в консоль: в тесте это шум
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('вместо упавшего раздела показывает сообщение с кодом ошибки', () => {
    render(
      <ErrorBoundary>
        <Broken
          error={new ApiError('INTERNAL_ERROR', 'boom', 500, null, 'req-77')}
        />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Код ошибки: req-77');
    expect(
      screen.getByRole('button', { name: 'Обновить страницу' }),
    ).toBeInTheDocument();
  });

  it('при смене адреса пробует показать раздел снова', () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="/a">
        <Broken error={new Error('render failed')} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();

    rerender(
      <ErrorBoundary resetKey="/b">
        <p>Раздел Б</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('Раздел Б')).toBeInTheDocument();
  });
});
