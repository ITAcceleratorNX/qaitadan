import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { RoleSummaryResponse } from '../../shared/api/schema';
import { requiredText } from '../../shared/lib/schema';
import { Modal } from '../../shared/ui/Modal';
import {
  Form,
  FormActions,
  SelectField,
  TextField,
} from '../../shared/ui/form';
import { roleQuery } from './api';
import { toGrants } from './grants';
import type { RoleValues } from './schema';

const EMPTY = 'none';

const newRoleSchema = z.object({
  name: requiredText(100),
  template: z.string(),
});

type NewRoleValues = z.infer<typeof newRoleSchema>;

/**
 * «Новая роль»: название и, если нужно, права другой роли как основа.
 * Роль ещё не сохраняется: её дорабатывают в редакторе и сохраняют с основанием.
 */
export function NewRoleModal({
  roles,
  onClose,
  onCreate,
}: {
  roles: RoleSummaryResponse[];
  onClose: () => void;
  onCreate: (draft: RoleValues) => void;
}) {
  const queryClient = useQueryClient();
  const templates = roles.filter(
    ({ isSystem, isActive }) => !isSystem && isActive,
  );
  const form = useForm<NewRoleValues>({
    resolver: zodResolver(newRoleSchema),
    defaultValues: { name: '', template: EMPTY },
  });

  async function create({ name, template }: NewRoleValues) {
    const draft: RoleValues = {
      name: name.trim(),
      description: '',
      directionMode: 'ON_ASSIGNMENT',
      directionIds: [],
      grants: [],
    };
    if (template !== EMPTY) {
      const source = await queryClient.query(roleQuery(template));
      Object.assign(draft, {
        description: `На основе роли «${source.name}»`,
        directionMode: source.directionMode,
        directionIds: source.directionIds,
        grants: toGrants(source.grants),
      });
    }
    onCreate(draft);
  }

  return (
    <Modal title="Новая роль" onClose={onClose}>
      <Form form={form} onSubmit={create}>
        <TextField
          control={form.control}
          name="name"
          label="Название"
          placeholder="Например, Аккаунт-менеджер"
          required
          maxLength={100}
        />
        <SelectField
          control={form.control}
          name="template"
          label="Скопировать права из"
          options={[
            { value: EMPTY, label: 'Без прав' },
            ...templates.map(({ id, name }) => ({ value: id, label: name })),
          ]}
        />
        <p className="hint">
          Права на учётные записи и роли не копируются: их дают только системные
          роли. Роль появится в списке после сохранения.
        </p>
        <FormActions onCancel={onClose} submitLabel="Создать" />
      </Form>
    </Modal>
  );
}
