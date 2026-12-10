import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { Modal } from '../../../shared/ui/Modal';
import { ErrorBanner } from '../../../shared/ui/QueryState';
import { useToast } from '../../../shared/ui/Toast';
import { projectsApi, type Project } from '../api';
import type { TeamRow } from '../teamApi';
import { useRefreshTeam } from './useRefreshTeam';

/**
 * Утверждение состава (ADR-27 D3): отмеченные кандидаты подбора становятся участниками,
 * остальные закрываются. После утверждения замены не требуют повторного утверждения (В7).
 */
export function ConfirmTeamModal({
  project,
  candidates,
  onClose,
}: {
  project: Project;
  candidates: TeamRow[];
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const [accepted, setAccepted] = useState(
    () => new Set(candidates.map(({ id }) => id)),
  );
  const save = useMutation({
    mutationFn: () =>
      projectsApi.confirmTeam(project.id, {
        version: project.version ?? 0,
        accept: candidates
          .filter(({ id }) => accepted.has(id))
          .map(({ id }) => id),
        reject: candidates
          .filter(({ id }) => !accepted.has(id))
          .map(({ id }) => id),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Состав утверждён');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title="Утвердить состав команды" onClose={onClose}>
      {candidates.length === 0 ? (
        <p className="hint">
          Кандидатов из подбора нет: утверждается текущий состав.
        </p>
      ) : (
        <>
          <p className="hint">
            Отмеченные кандидаты войдут в проект, остальные — нет.
          </p>
          <ul className="plain-list">
            {candidates.map((row) => (
              <li key={row.id}>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={accepted.has(row.id)}
                    onChange={(event) => {
                      const next = new Set(accepted);
                      if (event.target.checked) next.add(row.id);
                      else next.delete(row.id);
                      setAccepted(next);
                    }}
                  />
                  {row.employeeName} · {row.roleName}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <ErrorBanner error={save.error} />
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Отмена
        </Button>
        <Button
          loading={save.isPending}
          onClick={() => {
            save.mutate();
          }}
        >
          Утвердить
        </Button>
      </div>
    </Modal>
  );
}
