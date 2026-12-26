import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { PreliminaryTeamResponse } from '../../../shared/api/schema';
import { Button } from '../../../shared/ui/Button';
import { useConfirm } from '../../../shared/ui/ConfirmDialog';
import { EmptyState } from '../../../shared/ui/Feedback';
import { Modal } from '../../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { Form, FormActions, SelectField } from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { useAuth } from '../../auth/AuthContext';
import { employeesApi } from '../../employees/api';
import { dealsApi } from '../../sales/api';
import { PROJECTS_KEY } from '../api';
import { useReferences } from '../../references/ReferencesContext';
import {
  ADWAVE_ROLES_HINT,
  isOpen,
  preliminaryApi,
  projectRolesFor,
  projectRolesQuery,
} from '../teamApi';

const addSchema = z.object({
  projectRoleId: z.string().min(1, 'Выберите роль'),
  employeeId: z.string().min(1, 'Выберите специалиста'),
});
type AddForm = z.infer<typeof addSchema>;

/**
 * Кандидаты по сделке до подписания (1.8). При подписании проект запускается с ними как с
 * кандидатами, а состав утверждает опер. директор (ADR-27 D3).
 */
export function DealCandidatesModal({
  deal,
  onClose,
}: {
  deal: PreliminaryTeamResponse;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const { directions } = useReferences();
  const adwave = directions.some(
    ({ id, adwavePay }) => id === deal.directionId && adwavePay,
  );
  const toast = useToast();
  const confirm = useConfirm();
  const client = useQueryClient();
  const canWrite = can('preliminary_team.write');
  const key = [...PROJECTS_KEY, 'preliminary', deal.dealId] as const;
  const refresh = () => client.invalidateQueries({ queryKey: PROJECTS_KEY });
  const candidates = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => preliminaryApi.candidates(deal.dealId, signal),
  });
  const { data: roles = [] } = useQuery({
    ...projectRolesQuery,
    enabled: canWrite,
  });
  const { data: employees } = useQuery({
    queryKey: [...key, 'employees'],
    queryFn: ({ signal }) =>
      employeesApi.list(
        { status: 'active', directionId: deal.directionId ?? undefined },
        { page: 1, limit: 100 },
        signal,
      ),
    enabled: canWrite,
  });
  const form = useForm<AddForm>({
    resolver: zodResolver(addSchema),
    defaultValues: { projectRoleId: '', employeeId: '' },
  });
  const add = useMutation({
    mutationFn: async (values: AddForm) => {
      // Версию сделки берём свежей: подбор не меняет сделку, но сервер её блокирует
      const current = await dealsApi.get(deal.dealId);
      return preliminaryApi.add(deal.dealId, {
        version: current.version ?? 0,
        ...values,
      });
    },
    onSuccess: async () => {
      await refresh();
      form.reset();
      toast.success('Кандидат добавлен');
    },
  });
  const end = useMutation({
    mutationFn: (row: { id: string; version: number }) =>
      preliminaryApi.end(row.id, { version: row.version, reason: 'REMOVED' }),
    onSuccess: async () => {
      await refresh();
      toast.success('Кандидат снят');
    },
    onError: () => refresh(),
  });
  const open = (candidates.data ?? []).filter(isOpen);
  return (
    <Modal title={`Подбор: ${deal.dealTitle}`} onClose={onClose}>
      {candidates.isPending && <Loading />}
      <ErrorBanner error={candidates.error ?? end.error} />
      {!candidates.isPending && open.length === 0 && (
        <EmptyState title="Кандидатов пока нет" />
      )}
      <ul className="plain-list">
        {open.map((row) => (
          <li key={row.id}>
            <span>
              <strong>{row.employeeName}</strong>{' '}
              <span className="muted-line">{row.roleName}</span>
            </span>
            {canWrite && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void confirm({
                    title: `Снять кандидата ${row.employeeName}?`,
                    message: 'Он останется в истории подбора.',
                    confirmLabel: 'Снять',
                    danger: true,
                  }).then((ok) => {
                    if (ok) end.mutate(row);
                  })
                }
              >
                Снять
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canWrite && (
        <Form form={form} onSubmit={add.mutateAsync}>
          <SelectField
            control={form.control}
            name="projectRoleId"
            label="Роль"
            required
            options={projectRolesFor(roles, adwave).map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
          />
          {adwave && <p className="hint">{ADWAVE_ROLES_HINT}</p>}
          <SelectField
            control={form.control}
            name="employeeId"
            label="Специалист"
            required
            options={(employees?.items ?? []).map(({ id, fullName }) => ({
              value: id,
              label: fullName,
            }))}
          />
          <FormActions onCancel={onClose} submitLabel="Добавить кандидата" />
        </Form>
      )}
    </Modal>
  );
}
