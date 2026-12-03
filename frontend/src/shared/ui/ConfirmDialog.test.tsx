import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { ConfirmProvider, useConfirm } from './ConfirmDialog';

function Archive() {
  const confirm = useConfirm();
  const [answer, setAnswer] = useState('');
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          const confirmed = await confirm({
            title: 'Отправить в архив?',
            message: 'Запись нельзя будет выбрать.',
            confirmLabel: 'В архив',
          });
          setAnswer(confirmed ? 'да' : 'нет');
        }}
      >
        Архивировать
      </button>
      <output>{answer}</output>
    </>
  );
}

function renderArchive() {
  render(
    <ConfirmProvider>
      <Archive />
    </ConfirmProvider>,
  );
  return userEvent.setup();
}

describe('ConfirmDialog', () => {
  it('возвращает true по кнопке подтверждения', async () => {
    const user = renderArchive();
    await user.click(screen.getByRole('button', { name: 'Архивировать' }));
    expect(screen.getByText('Запись нельзя будет выбрать.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'В архив' }));
    expect(screen.getByRole('status')).toHaveTextContent('да');
    expect(screen.queryByText('Отправить в архив?')).not.toBeInTheDocument();
  });

  it('возвращает false по отмене', async () => {
    const user = renderArchive();
    await user.click(screen.getByRole('button', { name: 'Архивировать' }));
    await user.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.getByRole('status')).toHaveTextContent('нет');
  });
});
