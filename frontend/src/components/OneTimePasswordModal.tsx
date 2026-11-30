import { useState } from 'react';
import { Modal } from './Modal';

type OneTimePasswordModalProps = {
  fullName: string;
  email: string;
  password: string;
  onClose: () => void;
};

/** Пароль показывается один раз: закрыть окно можно только кнопкой. */
export function OneTimePasswordModal({
  fullName,
  email,
  password,
  onClose,
}: OneTimePasswordModalProps) {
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
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => void copy()}
        >
          {copied ? 'Скопировано' : 'Скопировать'}
        </button>
        <button className="btn" type="button" onClick={onClose}>
          Пароль сохранён, закрыть
        </button>
      </div>
    </Modal>
  );
}
