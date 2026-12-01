import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';

const MIN_LENGTH = 10;

export function ChangePasswordPage() {
  const { user, loading, changePassword } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (loading) return <div className="state">Загрузка…</div>;
  if (!user) return <Navigate to="/login" replace />;
  const isTemporary = user.mustChangePassword;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (next !== repeat) return setError('Пароли не совпадают');

    setSaving(true);
    try {
      await changePassword(current, next);
      navigate('/directories', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Не удалось сменить пароль'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="login-panel password-page">
      <form className="login-card" onSubmit={onSubmit}>
        <h1>{isTemporary ? 'Задайте свой пароль' : 'Смена пароля'}</h1>
        <p>
          {isTemporary
            ? 'Вы вошли с одноразовым паролем. Придумайте свой, чтобы продолжить работу.'
            : 'Сессии на других устройствах завершатся.'}
        </p>
        {error && (
          <div className="error-banner" role="alert">
            {error}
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
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="new-password">Новый пароль</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            minLength={MIN_LENGTH}
            aria-describedby="password-hint"
            required
          />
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
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
            required
          />
        </div>
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Сохранение…' : 'Сменить пароль'}
        </button>
        {!isTemporary && (
          <Link className="btn btn-secondary" to="/directories">
            Отмена
          </Link>
        )}
      </form>
    </div>
  );
}
