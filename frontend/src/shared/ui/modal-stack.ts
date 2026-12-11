import { useSyncExternalStore } from 'react';

/**
 * Открытые модальные окна, последнее — сверху. Окно из showModal() лежит в верхнем слое
 * браузера, а остальная страница становится inert: z-index не поднимет уведомление над
 * окном, и его кнопку нельзя нажать. Поэтому уведомления рисуются внутри верхнего окна.
 */
let stack: readonly HTMLDialogElement[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => {
    listener();
  });
}

export function pushModal(dialog: HTMLDialogElement) {
  stack = [...stack, dialog];
  emit();
}

export function removeModal(dialog: HTMLDialogElement) {
  stack = stack.filter((item) => item !== dialog);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Верхнее открытое модальное окно или null */
export function useTopModal(): HTMLDialogElement | null {
  return useSyncExternalStore(
    subscribe,
    () => stack.at(-1) ?? null,
    () => null,
  );
}
