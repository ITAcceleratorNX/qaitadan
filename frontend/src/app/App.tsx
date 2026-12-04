import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { LoginPage } from '../features/auth/LoginPage';
import { Loading } from '../shared/ui/QueryState';
import { AppLayout } from './AppLayout';

const ChangePasswordPage = lazy(
  () => import('../features/auth/ChangePasswordPage'),
);

/**
 * Вход и смена пароля — отдельные страницы. Все остальные адреса — разделы CRM:
 * их таблица — SECTIONS в sections.ts, страницу по адресу выбирает AppLayout.
 */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <Suspense fallback={<Loading />}>
            <ChangePasswordPage />
          </Suspense>
        }
      />
      <Route path="*" element={<AppLayout />} />
    </Routes>
  );
}
