import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './Button';
import { useTopModal } from './modal-stack';

type ToastTone = 'success' | 'error';
type Item = { id: number; tone: ToastTone; text: string };

export type Toasts = {
  /** «Услуга сохранена»: действие прошло, окно закрылось */
  success: (text: string) => void;
  /** Ошибка действия, у которого нет своего места на экране */
  error: (text: string) => void;
};

const ToastContext = createContext<Toasts | null>(null);

/** Одновременно видны последние три уведомления */
const VISIBLE = 3;

/**
 * Короткие уведомления в углу экрана. Исчезают сами, их можно закрыть.
 * Диктор зачитывает их: успех — после текущей фразы, ошибку — сразу.
 */
export function ToastProvider({
  children,
  duration = 5000,
}: {
  children: ReactNode;
  duration?: number;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const show = useCallback(
    (tone: ToastTone, text: string) => {
      nextId.current += 1;
      const id = nextId.current;
      setItems((current) => [...current, { id, tone, text }].slice(-VISIBLE));
      timers.current.set(
        id,
        window.setTimeout(() => {
          dismiss(id);
        }, duration),
      );
    },
    [dismiss, duration],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => {
        window.clearTimeout(timer);
      });
    };
  }, []);

  const api = useMemo<Toasts>(
    () => ({
      success: (text) => {
        show('success', text);
      },
      error: (text) => {
        show('error', text);
      },
    }),
    [show],
  );

  // Над открытым окном уведомление видно, только если оно внутри него (modal-stack.ts)
  const host = useTopModal();

  const region = (
    <div className="toast-region" aria-live="polite">
      {items.map(({ id, tone, text }) => (
        <div
          key={id}
          className={`toast tone-${tone}`}
          role={tone === 'error' ? 'alert' : 'status'}
        >
          <p>{text}</p>
          <IconButton
            icon="close"
            label="Закрыть уведомление"
            variant="ghost"
            size="sm"
            onClick={() => {
              dismiss(id);
            }}
          />
        </div>
      ))}
    </div>
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {host ? createPortal(region, host) : region}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const toasts = useContext(ToastContext);
  if (!toasts) throw new Error('useToast must be used within ToastProvider');
  return toasts;
}
