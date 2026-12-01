import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { AppLayout } from './components/AppLayout';
import { AccessLogPage } from './pages/AccessLogPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { LoginPage } from './pages/LoginPage';
import { DirectoriesPage } from './pages/DirectoriesPage';
import { UsersPage } from './pages/UsersPage';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route element={<AppLayout />}>
          <Route
            path="/directories"
            element={<Navigate to="/directories/services" replace />}
          />
          <Route path="/directories/:tab" element={<DirectoriesPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/access-log" element={<AccessLogPage />} />
          <Route
            path="/"
            element={<Navigate to="/directories/services" replace />}
          />
        </Route>
        <Route
          path="*"
          element={<Navigate to="/directories/services" replace />}
        />
      </Routes>
    </AuthProvider>
  );
}
