import type { ComponentProps } from 'react';
import type { useEditedVersion } from '../../../shared/lib/editedVersion';
import { EditActions } from '../../../shared/ui/EditActions';
import { useReferences } from '../../references/ReferencesContext';
import type { TeamRow } from '../teamApi';
import { assignmentChanges } from './assignmentChanges';

/** Кнопки формы назначения: чужое изменение участника показывают до сохранения. */
export function AssignmentActions({
  row,
  edit,
  ...actions
}: {
  row: TeamRow;
  edit: ReturnType<typeof useEditedVersion<TeamRow>>;
} & Omit<ComponentProps<typeof EditActions>, 'edit' | 'changes'>) {
  const { label } = useReferences();
  return (
    <EditActions
      edit={edit}
      changes={() => assignmentChanges(edit.base, row, label)}
      {...actions}
    />
  );
}
