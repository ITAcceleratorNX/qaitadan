import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { errorMessage } from '../../shared/api/errors';
import { Loading } from '../../shared/ui/QueryState';
import { Button, buttonClass } from '../../shared/ui/Button';
import { useAuth } from './AuthContext';

/** Как на backend (findPasswordProblem): остальное он проверит сам. */
const MIN_LENGTH = 10;

const schema = z
  .object({
    current: z.string().min(1, 'Введите пароль'),
    next: z
      .string()
      .min(MIN_LENGTH, `Пароль должен быть не короче ${MIN_LENGTH} символов`),
    repeat: z.string(),
  })
  .refine(({ next, repeat }) => next === repeat, {
    error: 'Пароли не совпадают',
    path: ['repeat'],
  });

type PasswordForm = z.infer<typeof schema>;

export default function ChangePasswordPage() {
  const { user, loading, changePassword } = useAuth();
  const navigate = useNavigate();
  const form = useForm<PasswordForm>({
    resolver: zodResolver(schema),
    defaultValues: { current: '', next: '', repeat: '' },
  });
  const { errors, isSubmitting } = form.formState;

  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  const isTemporary = user.mustChangePassword;

  const onSubmit = form.handleSubmit(async ({ current, next }) => {
    try {
      await changePassword(current, next);
      await navigate('/directories', { replace: true });
    } catch (error) {
      form.setError('root.server', { message: errorMessage(error) });
    }
  });

  return (
    <div className="login-panel password-page">
      <form
        className="login-card"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <h1>{isTemporary ? 'Задайте свой пароль' : 'Смена пароля'}</h1>
        <p>
          {isTemporary
            ? 'Вы вошли с одноразовым паролем. Придумайте свой, чтобы продолжить работу.'
            : 'Сессии на других устройствах завершатся.'}
        </p>
        {errors.root?.server && (
          <div className="error-banner" role="alert">
            {errors.root.server.message}
          </div>
        )}
        {/* Менеджер паролей поймёт, для какой учётной записи сохранить новый пароль */}
        <input
          type="text"
          autoComplete="username"
          value={user.email}
          readOnly
          hidden
        />
        <div className="field">
          <label htmlFor="current-password">
            {isTemporary ? 'Одноразовый пароль' : 'Текущий пароль'}
          </label>
          <input
            id="current-password"
            type="password"
            autoComplete="current-password"
            {...form.register('current')}
          />
          {errors.current && (
            <div className="field-error">{errors.current.message}</div>
          )}
        </div>
        <div className="field">
          <label htmlFor="new-password">Новый пароль</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            aria-describedby="password-hint"
            {...form.register('next')}
          />
          {errors.next && (
            <div className="field-error">{errors.next.message}</div>
          )}
          <p className="hint" id="password-hint">
            Не короче {MIN_LENGTH} символов. Лучше всего — фраза из нескольких
            случайных слов, не связанных с вами и компанией.
          </p>
        </div>
        <div className="field">
          <label htmlFor="repeat-password">Новый пароль ещё раз</label>
          <input
            id="repeat-password"
            type="password"
            autoComplete="new-password"
            {...form.register('repeat')}
          />
          {errors.repeat && (
            <div className="field-error">{errors.repeat.message}</div>
          )}
        </div>
        <Button type="submit" loading={isSubmitting}>
          {isSubmitting ? 'Сохранение…' : 'Сменить пароль'}
        </Button>
        {!isTemporary && (
          <Link className={buttonClass({ variant: 'secondary' })} to="/">
            Отмена
          </Link>
        )}
      </form>
    </div>
  );
}
