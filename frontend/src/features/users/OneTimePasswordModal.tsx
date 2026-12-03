import { useState } from 'react';
import { Modal } from '../../shared/ui/Modal';
import { Button } from '../../shared/ui/Button';

/** Пароль показывается один раз: закрыть окно можно только кнопкой. */
export function OneTimePasswordModal({
  fullName,
  email,
  password,
  onClose,
}: {
  fullName: string;
  email: string;
  password: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      // Буфер обмена недоступен: пароль можно выделить и скопировать вручную
      setCopied(false);
    }
  }

  return (
    <Modal title="Одноразовый пароль" onClose={() => undefined}>
      <p className="hint">
        Пароль показывается только сейчас и действует 72 часа. Передайте его
        лично или по защищённому каналу: при первом входе {fullName} задаст
        свой.
      </p>
      <p>
        {fullName} · {email}
      </p>
      <code className="one-time-password">{password}</code>
      <div className="modal-actions">
        <Button variant="secondary" onClick={() => void copy()}>
          {copied ? 'Скопировано' : 'Скопировать'}
        </Button>
        <Button onClick={onClose}>Пароль сохранён, закрыть</Button>
      </div>
    </Modal>
  );
}
