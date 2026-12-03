import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage } from '../features/auth/LoginPage';
import { Loading } from '../shared/ui/QueryState';
import { AppLayout } from './AppLayout';
import { SECTIONS, useSections } from './sections';

const ChangePasswordPage = lazy(
  () => import('../features/auth/ChangePasswordPage'),
);

/** Первый доступный раздел; без прав AppLayout сам скажет, что доступа нет. */
function Home() {
  const [first] = useSections();
  return first ? <Navigate to={first.path} replace /> : null;
}

/** Раздел без права не открывается и по прямой ссылке. Сами данные защищает backend. */
function SectionRoute({ index }: { index: number }) {
  const sections = useSections();
  const section = SECTIONS[index];
  if (!section || !sections.includes(section)) return <Home />;
  const Page = section.page;
  return <Page />;
}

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
      <Route element={<AppLayout />}>
        {SECTIONS.map(({ path }, index) => (
          <Route
            key={path}
            path={path}
            element={<SectionRoute index={index} />}
          />
        ))}
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
  );
}
