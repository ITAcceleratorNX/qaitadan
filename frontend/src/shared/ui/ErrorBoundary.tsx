import { Component, type ErrorInfo, type ReactNode } from 'react';
import { errorMessage } from '../api/errors';

type Props = {
  children: ReactNode;
  /** Сменился адрес — пробуем показать страницу снова */
  resetKey?: string;
};

type State = { error: unknown; resetKey?: string };

/**
 * Ошибка при отрисовке не роняет всё приложение: вместо раздела — сообщение и кнопка.
 * У ошибки сервера в тексте её код (requestId): по нему её находят в журнале (§13.3).
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(
    props: Props,
    state: State,
  ): Partial<State> | null {
    if (props.resetKey === state.resetKey) return null;
    return { error: null, resetKey: props.resetKey };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    // Отчётов в сторонние сервисы нет (решение №33): ошибка видна в консоли браузера
    // eslint-disable-next-line no-console -- единственное место, где ошибка интерфейса записывается
    console.error(error, info.componentStack);
  }

  override render() {
    if (this.state.error === null) return this.props.children;
    return (
      <div className="error-page" role="alert">
        <h2>Раздел не открылся</h2>
        <p>{errorMessage(this.state.error)}</p>
        <button
          className="btn"
          type="button"
          onClick={() => {
            window.location.reload();
          }}
        >
          Обновить страницу
        </button>
      </div>
    );
  }
}
