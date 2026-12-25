import type { Project } from '../api';
import type { TeamRow } from '../teamApi';
import type { VolumeRow } from '../volumes';
import { AssignModal } from './AssignModal';
import { ConfirmTeamModal } from './ConfirmTeamModal';
import { EndModal } from './EndModal';
import { PaymentTermModal } from './PaymentTermModal';
import { PayPercentModal } from './PayPercentModal';
import { ReplaceModal } from './ReplaceModal';
import { TransferModal } from './TransferModal';

export type TeamDialog =
  | { kind: 'assign' }
  | { kind: 'confirm' }
  | {
      kind: 'replace' | 'end' | 'rate' | 'percent' | 'transfer';
      row: TeamRow;
    };

/** Открытый диалог команды. Участник — из свежего ответа: так видно чужое изменение. */
export function TeamDialogs({
  dialog,
  project,
  target,
  candidates,
  rows,
  volumesOf,
  onClose,
}: {
  dialog: TeamDialog;
  project: Project;
  /** Тимлид Adwave: только свои таргетологи */
  target: boolean;
  candidates: TeamRow[];
  rows: TeamRow[];
  volumesOf: (row: TeamRow) => VolumeRow[];
  onClose: () => void;
}) {
  if (dialog.kind === 'assign')
    return <AssignModal project={project} target={target} onClose={onClose} />;
  if (dialog.kind === 'confirm')
    return (
      <ConfirmTeamModal
        project={project}
        candidates={candidates}
        onClose={onClose}
      />
    );
  const row = rows.find(({ id }) => id === dialog.row.id) ?? dialog.row;
  switch (dialog.kind) {
    case 'replace':
      return (
        <ReplaceModal
          row={row}
          adwave={project.rules?.adwavePay === true}
          volumes={volumesOf(row)}
          target={target}
          onClose={onClose}
        />
      );
    case 'transfer':
      return <TransferModal row={row} target={target} onClose={onClose} />;
    case 'end':
      return <EndModal row={row} target={target} onClose={onClose} />;
    case 'rate':
      return <PaymentTermModal row={row} onClose={onClose} />;
    case 'percent':
      return (
        <PayPercentModal row={row} volumes={volumesOf(row)} onClose={onClose} />
      );
  }
}
