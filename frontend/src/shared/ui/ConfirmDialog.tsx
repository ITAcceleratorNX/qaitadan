import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

type Question = {
  title: string;
  message: string;
  /** Что именно затронет действие: под текстом вопроса */
  details?: ReactNode;
  confirmLabel: string;
  /** Необратимое или заметное действие: кнопка красная */
  danger?: boolean;
};

type Pending = Question & { resolve: (confirmed: boolean) => void };

const ConfirmContext = createContext<
  ((question: Question) => Promise<boolean>) | null
>(null);

/** Диалог подтверждения вместо window.confirm: в стиле приложения и доступен с клавиатуры. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback(
    (question: Question) =>
      new Promise<boolean>((resolve) => {
        setPending({ ...question, resolve });
      }),
    [],
  );

  const answer = (confirmed: boolean) => {
    pending?.resolve(confirmed);
    setPending(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <Modal
          title={pending.title}
          onClose={() => {
            answer(false);
          }}
        >
          <p>{pending.message}</p>
          {pending.details}
          {/* Окно ставит фокус на первую кнопку: случайный Enter не подтвердит действие */}
          <div className="modal-actions">
            <Button
              variant="secondary"
              onClick={() => {
                answer(false);
              }}
            >
              Отмена
            </Button>
            <Button
              variant={pending.danger ? 'danger' : 'primary'}
              onClick={() => {
                answer(true);
              }}
            >
              {pending.confirmLabel}
            </Button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

/** confirm({ … }) → true, если пользователь подтвердил. */
export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm)
    throw new Error('useConfirm must be used within ConfirmProvider');
  return confirm;
}
