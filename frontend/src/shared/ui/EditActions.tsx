import type { ComponentProps } from 'react';
import { ApiError } from '../api/errors';
import { ChangedNotice } from './ChangedNotice';
import { FormActions } from './form';

type Save = { isPending: boolean; isSuccess: boolean; error: unknown };

/** Ответа не было: запрос мог сохраниться, и повтор с тем же ключом это выяснит. */
const unanswered = ({ error }: Save) =>
  Boolean(error) && !(error instanceof ApiError && error.status < 500);

/**
 * Кнопки формы, которая правит версию записи. Если запись изменил кто-то другой, сначала
 * видно, что изменилось, и только потом можно сохранить. Своё же сохранение — не чужое.
 */
export function EditActions({
  edit,
  changes,
  save,
  ...actions
}: {
  edit: { changed: boolean; accept: () => void };
  changes: () => string[];
  save: Save;
} & Omit<ComponentProps<typeof FormActions>, 'disabled'>) {
  const conflict =
    edit.changed && !save.isPending && !save.isSuccess && !unanswered(save);
  return (
    <>
      {conflict && <ChangedNotice changes={changes()} onAccept={edit.accept} />}
      <FormActions {...actions} disabled={conflict} />
    </>
  );
}
