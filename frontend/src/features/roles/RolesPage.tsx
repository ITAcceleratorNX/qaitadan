import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { catalogQuery, roleQuery, rolesQuery } from './api';
import { NewRoleModal } from './NewRoleModal';
import { RoleEditor } from './RoleEditor';
import { RoleList } from './RoleList';
import { toValues, type RoleValues } from './schema';

/**
 * Настройки → Роли (§2 плана ролей): слева список, справа права выбранной роли.
 * Выбранная роль — в адресе (`?role=`), чтобы ссылку можно было переслать.
 */
export default function RolesPage() {
  const { can } = useAuth();
  const confirm = useConfirm();
  const canManage = can('roles.manage');
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<RoleValues | null>(null);
  const [creating, setCreating] = useState(false);
  const [dirty, setDirty] = useState(false);
  const roles = useQuery(rolesQuery);
  const catalog = useQuery(catalogQuery);
  const list = roles.data ?? [];
  const selectedId =
    params.get('role') ??
    (list.find(({ isSystem }) => !isSystem) ?? list.at(0))?.id ??
    null;
  const role = useQuery({
    ...roleQuery(selectedId ?? ''),
    enabled: selectedId !== null && draft === null,
  });

  /** Несохранённые изменения пропадут: сначала спросить. */
  async function leave() {
    if (!dirty) return true;
    return confirm({
      title: 'Уйти без сохранения?',
      message: 'Изменения роли не сохранены и пропадут.',
      confirmLabel: 'Уйти',
      danger: true,
    });
  }

  async function select(id: string) {
    if (draft === null && id === selectedId) return;
    if (!(await leave())) return;
    setDraft(null);
    setDirty(false);
    setParams({ role: id });
  }

  if (roles.error || catalog.error)
    return <ErrorBanner error={roles.error ?? catalog.error} />;
  if (!roles.data || !catalog.data) return <Loading />;

  const editor = () => {
    if (draft)
      return (
        <RoleEditor
          key="new"
          catalog={catalog.data}
          saved={null}
          initial={draft}
          canManage={canManage}
          onSaved={(saved) => {
            setDraft(null);
            setDirty(false);
            setParams({ role: saved.id });
          }}
          onCancelNew={() => {
            setDraft(null);
            setDirty(false);
          }}
          onDirtyChange={setDirty}
        />
      );
    if (selectedId === null)
      return <p className="grant-empty">Ролей пока нет.</p>;
    if (role.error) return <ErrorBanner error={role.error} />;
    if (!role.data) return <Loading />;
    return (
      <RoleEditor
        // Сохранение меняет версию: форма начинается заново с сохранённых значений
        key={`${role.data.id}:${role.data.version}`}
        catalog={catalog.data}
        saved={role.data}
        initial={toValues(catalog.data, role.data)}
        canManage={canManage}
        onSaved={() => {
          setDirty(false);
        }}
        onCancelNew={() => undefined}
        onDirtyChange={setDirty}
      />
    );
  };

  return (
    <div className="roles-layout">
      <RoleList
        roles={roles.data}
        selectedId={selectedId}
        draftName={draft ? draft.name : null}
        onSelect={(id) => {
          void select(id);
        }}
        onCreate={
          canManage
            ? () => {
                void leave().then((ok) => {
                  if (ok) setCreating(true);
                });
              }
            : undefined
        }
      />
      {editor()}
      {creating && (
        <NewRoleModal
          roles={roles.data}
          onClose={() => {
            setCreating(false);
          }}
          onCreate={(values) => {
            setCreating(false);
            setDirty(false);
            setDraft(values);
          }}
        />
      )}
    </div>
  );
}
