import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { errorMessage } from '../../shared/api/errors';
import { Button } from '../../shared/ui/Button';
import { useAuth } from './AuthContext';

const schema = z.object({
  email: z.email('Введите email'),
  password: z.string().min(1, 'Введите пароль'),
});

type LoginForm = z.infer<typeof schema>;

/** Куда вернуться после входа: страница, с которой отправили на вход, иначе Главная. */
function useReturnPath() {
  const state: unknown = useLocation().state;
  const from =
    typeof state === 'object' && state !== null && 'from' in state
      ? (state.from as { pathname?: unknown; search?: unknown } | null)
      : null;
  if (typeof from?.pathname !== 'string' || from.pathname === '/login') {
    return '/';
  }
  return `${from.pathname}${typeof from.search === 'string' ? from.search : ''}`;
}

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const target = useReturnPath();
  const form = useForm<LoginForm>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  if (!loading && user) return <Navigate to={target} replace />;

  const onSubmit = form.handleSubmit(async ({ email, password }) => {
    try {
      await login(email, password);
      await navigate(target, { replace: true });
    } catch (error) {
      form.setError('root.server', { message: errorMessage(error) });
    }
  });

  return (
    <div className="login-page">
      <aside className="login-hero">
        <h1 className="login-hero-brand">Qaitadan CRM</h1>
        <p>
          Внутренняя CRM в логике воронки: справочники услуг, пакетов и
          исполнителей — дальше сделки, проекты и финансы.
        </p>
      </aside>

      <div className="login-panel">
        <form
          className="login-card"
          noValidate
          onSubmit={(event) => void onSubmit(event)}
        >
          <h1>Вход в CRM</h1>
          <p>Рабочее пространство команды Qaitadan</p>
          {errors.root?.server && (
            <div className="error-banner" role="alert">
              {errors.root.server.message}
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              aria-invalid={errors.email ? true : undefined}
              {...form.register('email')}
            />
            {errors.email && (
              <div className="field-error">{errors.email.message}</div>
            )}
          </div>
          <div className="field">
            <label htmlFor="password">Пароль</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={errors.password ? true : undefined}
              {...form.register('password')}
            />
            {errors.password && (
              <div className="field-error">{errors.password.message}</div>
            )}
          </div>
          <Button type="submit" loading={isSubmitting}>
            {isSubmitting ? 'Вход…' : 'Войти'}
          </Button>
        </form>
      </div>
    </div>
  );
}
