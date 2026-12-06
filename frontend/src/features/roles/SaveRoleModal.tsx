import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { RoleDiffResponse, RoleResponse } from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { Form, FormActions, TextField } from '../../shared/ui/form';
import { useReferences } from '../references/ReferencesContext';
import { ROLES_KEY, rolesApi } from './api';
import { findLevel, grantLabel, type Catalog, type Grant } from './grants';
import { LEVEL_NAMES, people } from './levels';
import {
  reasonSchema,
  toRoleBody,
  type ReasonValues,
  type RoleValues,
} from './schema';

type SaveRoleModalProps = {
  catalog: Catalog;
  /** null — новая роль */
  role: RoleResponse | null;
  values: RoleValues;
  onClose: () => void;
  onSaved: (role: RoleResponse) => void;
};

/**
 * «Что изменится»: тот же расчёт, которым backend проверит сохранение (`diffRole()`).
 * Основание обязательно и попадёт в журнал доступов.
 */
export function SaveRoleModal({
  catalog,
  role,
  values,
  onClose,
  onSaved,
}: SaveRoleModalProps) {
  const queryClient = useQueryClient();
  const body = toRoleBody(values);
  const preview = useQuery({
    queryKey: [...ROLES_KEY, 'preview', role?.id ?? 'new', body],
    queryFn: () =>
      role ? rolesApi.preview(role.id, body) : rolesApi.previewNew(body),
    gcTime: 0,
  });
  const form = useForm<ReasonValues>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: '' },
  });
  const save = useMutation({
    mutationFn: ({ reason }: ReasonValues) =>
      role
        ? rolesApi.update(role.id, { ...body, version: role.version, reason })
        : rolesApi.create({ ...body, reason }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ROLES_KEY });
      onSaved(saved);
    },
  });
  const problems = preview.data?.problems ?? [];

  return (
    <Modal title={`Сохранить роль «${body.name}»?`} onClose={onClose}>
      {preview.isPending && <Loading text="Считаем, что изменится…" />}
      <ErrorBanner error={preview.error} />
      {preview.data && <DiffView catalog={catalog} diff={preview.data} />}
      {problems.length > 0 && (
        <div className="error-banner" role="alert">
          Сохранить нельзя:
          <ul>
            {problems.map(({ code, message }) => (
              <li key={code}>{message}</li>
            ))}
          </ul>
        </div>
      )}
      {preview.data && problems.length === 0 ? (
        <Form form={form} onSubmit={save.mutateAsync}>
          <TextField
            control={form.control}
            name="reason"
            label="Основание (попадёт в журнал доступов)"
            placeholder="Например, решение ПМ от 04.12"
            required
            maxLength={500}
          />
          <FormActions onCancel={onClose} submitLabel="Сохранить" />
        </Form>
      ) : (
        // Сохранить пока нельзя: расчёт не готов или backend нашёл препятствие
        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose}>
            {preview.isPending ? 'Отмена' : 'Закрыть'}
          </Button>
        </div>
      )}
    </Modal>
  );
}

function DiffView({
  catalog,
  diff,
}: {
  catalog: Catalog;
  diff: RoleDiffResponse;
}) {
  const { directions } = useReferences();
  const describe = (grant: Grant) => grantLabel(catalog, grant);
  const directionNames = (ids: string[]) =>
    ids
      .map(
        (id) => directions.find((direction) => direction.id === id)?.name ?? id,
      )
      .join(', ');
  const modeName = (code: string | null) =>
    catalog.directionModes.find((mode) => mode.code === code)?.name ?? '—';
  const { grants, level, directionMode } = diff;

  const blocks = [
    { title: 'Появятся', tone: 'added', items: grants.added.map(describe) },
    {
      title: 'Изменятся',
      tone: 'changed',
      items: grants.changed.map(
        ({ resource, scope, from, to }) =>
          `${describe({ resource, scope, level: from })} → ${(
            findLevel(catalog, { resource, level: to })?.name ?? to
          ).toLowerCase()}`,
      ),
    },
    { title: 'Пропадут', tone: 'removed', items: grants.removed.map(describe) },
    {
      title: 'Направления',
      tone: 'changed',
      items: [
        ...(directionMode.from !== directionMode.to && directionMode.from
          ? [`${modeName(directionMode.from)} → ${modeName(directionMode.to)}`]
          : []),
        ...(diff.directions.added.length > 0
          ? [`Добавятся: ${directionNames(diff.directions.added)}`]
          : []),
        ...(diff.directions.removed.length > 0
          ? [`Уберутся: ${directionNames(diff.directions.removed)}`]
          : []),
      ],
    },
  ].filter(({ items }) => items.length > 0);

  return (
    <div className="role-diff">
      {blocks.map(({ title, tone, items }) => (
        <div key={title} className={`role-diff-block is-${tone}`}>
          <strong>{title}</strong>
          <ul>
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
      <p>
        <strong>Уровень учётной записи:</strong>{' '}
        {level.from && level.from !== level.to
          ? `«${LEVEL_NAMES[level.from]}» → «${LEVEL_NAMES[level.to]}»`
          : `«${LEVEL_NAMES[level.to]}»`}
      </p>
      <p>
        <strong>Затронет:</strong>{' '}
        {diff.holders > 0
          ? `${people(diff.holders)}. Новые права действуют с их следующего действия, входить заново не нужно.`
          : 'роль пока никому не назначена.'}
      </p>
    </div>
  );
}
