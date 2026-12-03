import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { startErrorReporting } from './monitoring';
import './styles/app.css';

// Приложение не ждёт настройки: ошибки первых миллисекунд в Sentry не попадут
void startErrorReporting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
