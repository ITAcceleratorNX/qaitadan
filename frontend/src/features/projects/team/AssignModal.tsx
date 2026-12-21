import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../../shared/ui/Modal';
import {
  DateField,
  DecimalField,
  Form,
  FormActions,
} from '../../../shared/ui/form';
import { toDecimal } from '../../../shared/lib/schema';
import { useToast } from '../../../shared/ui/Toast';
import type { Project } from '../api';
import { assignSchema, type AssignForm } from '../schema';
import { teamApi } from '../teamApi';
import { CandidatePicker } from './CandidatePicker';
import { useRefreshTeam } from './useRefreshTeam';

/**
 * Назначение участника. Тимлид Adwave назначает своего таргетолога и этим берёт проект:
 * если его уже взял другой тимлид, сервер ответит «Проект уже взят».
 */
export function AssignModal({
  project,
  target,
  onClose,
}: {
  project: Project;
  target: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTeam();
  const form = useForm<AssignForm>({
    resolver: zodResolver(assignSchema),
    defaultValues: {
      projectRoleId: '',
      employeeId: '',
      validFrom: '',
      sharePercent: '',
    },
  });
  const save = useMutation({
    mutationFn: (values: AssignForm) =>
      teamApi.assign(project.id, target, {
        version: project.version ?? 0,
        employeeId: values.employeeId,
        projectRoleId: values.projectRoleId,
        ...(values.validFrom ? { validFrom: values.validFrom } : {}),
        ...(values.sharePercent.trim()
          ? { sharePercent: toDecimal(values.sharePercent) }
          : {}),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Участник назначен');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <Modal title="Назначить участника" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <CandidatePicker
          control={form.control}
          projectId={project.id}
          target={target}
        />
        <DateField control={form.control} name="validFrom" label="С даты" />
        {project.rules?.adwavePay && (
          <DecimalField
            control={form.control}
            name="sharePercent"
            label="Доля участия, % (пусто — 100)"
          />
        )}
        <FormActions onCancel={onClose} submitLabel="Назначить" />
      </Form>
    </Modal>
  );
}
