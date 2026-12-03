import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider, useToast } from './Toast';

function Actions() {
  const toast = useToast();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          toast.success('Услуга сохранена');
        }}
      >
        Успех
      </button>
      <button
        type="button"
        onClick={() => {
          toast.error('Не удалось сохранить');
        }}
      >
        Ошибка
      </button>
    </>
  );
}

function renderToasts() {
  render(
    <ToastProvider duration={1000}>
      <Actions />
    </ToastProvider>,
  );
}

describe('Toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('успех зачитывается вежливо, ошибка — сразу', () => {
    renderToasts();
    fireEvent.click(screen.getByRole('button', { name: 'Успех' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ошибка' }));

    expect(screen.getByRole('status')).toHaveTextContent('Услуга сохранена');
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось сохранить');
  });

  it('исчезает сам', () => {
    vi.useFakeTimers();
    renderToasts();
    fireEvent.click(screen.getByRole('button', { name: 'Успех' }));
    expect(screen.getByText('Услуга сохранена')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByText('Услуга сохранена')).not.toBeInTheDocument();
  });

  it('закрывается кнопкой', () => {
    renderToasts();
    fireEvent.click(screen.getByRole('button', { name: 'Успех' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Закрыть уведомление' }),
    );
    expect(screen.queryByText('Услуга сохранена')).not.toBeInTheDocument();
  });

  it('показывает не больше трёх последних', () => {
    renderToasts();
    const success = screen.getByRole('button', { name: 'Успех' });
    for (let i = 0; i < 4; i += 1) fireEvent.click(success);
    expect(screen.getAllByRole('status')).toHaveLength(3);
  });
});
