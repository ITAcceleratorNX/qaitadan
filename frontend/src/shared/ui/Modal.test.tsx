import { fireEvent, render, screen } from '@testing-library/react';
import { Modal } from './Modal';

describe('Вложенные модальные окна', () => {
  it('Escape во вложенном окне не закрывает основную карточку', () => {
    const closeParent = vi.fn();
    const closeChild = vi.fn();
    render(
      <Modal title="Карточка" onClose={closeParent}>
        <Modal title="Редактирование" onClose={closeChild}>
          Форма
        </Modal>
      </Modal>,
    );
    fireEvent(
      screen.getByRole('dialog', { name: 'Редактирование' }),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    expect(closeChild).toHaveBeenCalledTimes(1);
    expect(closeParent).not.toHaveBeenCalled();
  });
});
