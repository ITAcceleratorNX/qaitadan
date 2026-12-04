import { Link } from 'react-router-dom';
import { buttonClass } from '../shared/ui/Button';
import { EmptyState } from '../shared/ui/Feedback';

function HomeLink() {
  return (
    <Link className={buttonClass({ variant: 'secondary' })} to="/">
      На главную
    </Link>
  );
}

/** Раздел из меню, который ещё не сделан. */
export function PlaceholderPage() {
  return (
    <EmptyState
      icon="tools"
      title="Раздел в разработке"
      description="Он появится в следующих версиях CRM. Остальные разделы — в меню слева."
    />
  );
}

/** 403: раздел есть, но прав на него нет. Данные backend всё равно не отдаст. */
export function ForbiddenPage() {
  return (
    <EmptyState
      icon="lock"
      title="Нет доступа к разделу"
      description="У ваших ролей нет прав на этот раздел. Если он нужен для работы, обратитесь к администратору."
      action={<HomeLink />}
    />
  );
}

/** 404: такого адреса в CRM нет. */
export function NotFoundPage() {
  return (
    <EmptyState
      icon="signpost"
      title="Страница не найдена"
      description="Проверьте адрес или откройте раздел из меню."
      action={<HomeLink />}
    />
  );
}

/** У ролей пользователя нет ни одного права, например, доступ роли ещё не согласован. */
export function NoAccessPage() {
  return (
    <EmptyState
      icon="lock"
      title="У ваших ролей ещё нет прав"
      description="Например, доступ роли пока не согласован. Обратитесь к администратору."
    />
  );
}
