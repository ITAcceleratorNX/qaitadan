import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './Button';
import { pushModal, removeModal } from './modal-stack';

/**
 * Окно поверх страницы: нативный <dialog> держит фокус внутри и закрывается по Escape.
 * Щелчок мимо окна его не закрывает: в форме не должны теряться введённые данные.
 */
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    pushModal(dialog);
    return () => {
      removeModal(dialog);
      dialog.close();
    };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <IconButton
          icon="close"
          variant="ghost"
          label="Закрыть окно"
          onClick={onClose}
        />
      </header>
      <div className="modal-body">{children}</div>
    </dialog>,
    document.body,
  );
}
