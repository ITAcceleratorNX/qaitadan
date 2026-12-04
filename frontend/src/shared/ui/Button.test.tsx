import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button, buttonClass, IconButton } from './Button';

describe('Button', () => {
  it('по умолчанию не отправляет форму', () => {
    render(<Button>Сохранить</Button>);
    expect(screen.getByRole('button', { name: 'Сохранить' })).toHaveAttribute(
      'type',
      'button',
    );
  });

  it('во время действия недоступна и сообщает о занятости', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Сохранение…
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Сохранение…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');

    await userEvent.setup().click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('собирает классы варианта и размера', () => {
    expect(buttonClass()).toBe('btn');
    expect(buttonClass({ variant: 'danger', size: 'sm' })).toBe(
      'btn btn-danger btn-sm',
    );
    render(
      <Button variant="secondary" icon="plus">
        Добавить
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Добавить' })).toHaveClass(
      'btn',
      'btn-secondary',
    );
  });
});

describe('IconButton', () => {
  it('подписана для диктора и подсказки', () => {
    render(<IconButton icon="close" label="Закрыть" />);
    const button = screen.getByRole('button', { name: 'Закрыть' });
    expect(button).toHaveAttribute('title', 'Закрыть');
    expect(button).toHaveClass('btn-icon');
  });
});
