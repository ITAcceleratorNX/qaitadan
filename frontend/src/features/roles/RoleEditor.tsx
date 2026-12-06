import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type {
  RoleResponse,
  UserWithPasswordResponse,
} from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import { Form, TextAreaField, TextField } from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { useAuth } from '../auth/AuthContext';
import { OneTimePasswordModal } from '../users/OneTimePasswordModal';
import { ArchiveRoleModal } from './ArchiveRoleModal';
import { AssignRoleModal } from './AssignRoleModal';
import { describeChanges } from './changes';
import { DirectionsFieldset } from './DirectionsFieldset';
import { GrantSection } from './GrantSection';
import type { Catalog } from './grants';
import { Holders } from './Holders';
import { LEVEL_WHO, LevelBadge } from './levels';
import { SaveRoleModal } from './SaveRoleModal';
import { roleSchema, type RoleValues } from './schema';

type RoleEditorProps = {
  catalog: Catalog;
  /** Сохранённая роль; null — новая, ещё не сохранена */
  saved: RoleResponse | null;
  initial: RoleValues;
  /** Есть право roles.manage */
  canManage: boolean;
  onSaved: (role: RoleResponse) => void;
  onCancelNew: () => void;
  onDirtyChange: (dirty: boolean) => void;
};

type Dialog = 'save' | 'archive' | 'assign' | null;

/** Редактор роли (§2 плана ролей): название, направления и права по разделам каталога. */
export function RoleEditor({
  catalog,
  saved: role,
  initial,
  canManage,
  onSaved,
  onCancelNew,
  onDirtyChange,
}: RoleEditorProps) {
  const { can } = useAuth();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [password, setPassword] = useState<UserWithPasswordResponse | null>(
    null,
  );
  const form = useForm<RoleValues>({
    resolver: zodResolver(roleSchema),
    defaultValues: initial,
  });
  const values = useWatch({ control: form.control }) as RoleValues;
  const readOnly = !canManage || role?.isSystem === true;
  const holders = role?.holders ?? 0;
  const changes = describeChanges(
    catalog,
    role ? initial : null,
    values,
    holders,
  );

  useEffect(() => {
    onDirtyChange(!readOnly && changes.dirty);
  }, [onDirtyChange, readOnly, changes.dirty]);

  const touched = { shouldDirty: true, shouldValidate: true } as const;

  return (
    <section className="role-editor" aria-label="Редактор роли">
      <Form
        form={form}
        onSubmit={() => {
          setDialog('save');
          return Promise.resolve();
        }}
      >
        <div className="role-editor-body">
          {role?.isSystem && (
            <p className="info-note" role="note">
              <strong>Системная роль.</strong> Её права меняются только с новой
              версией CRM, а выдают её командой на сервере. Так никто не выдаст
              себе полный доступ через интерфейс.
            </p>
          )}
          {!canManage && !role?.isSystem && (
            <p className="info-note" role="note">
              Роли меняют CEO и операционный директор. Здесь видно, что
              разрешает каждая.
            </p>
          )}
          <TextField
            control={form.control}
            name="name"
            label="Название"
            required
            maxLength={100}
            disabled={readOnly}
          />
          <TextAreaField
            control={form.control}
            name="description"
            label="Для чего роль"
            required
            maxLength={500}
            disabled={readOnly}
          />
          {role && (
            <Holders
              role={role}
              onAssign={
                can('users.manage') && role.isActive && !role.isSystem
                  ? () => {
                      setDialog('assign');
                    }
                  : undefined
              }
            />
          )}
          <DirectionsFieldset
            catalog={catalog}
            mode={values.directionMode}
            directionIds={values.directionIds}
            savedIds={initial.directionIds}
            readOnly={readOnly}
            modeLocked={holders > 0}
            error={form.formState.errors.directionIds?.message}
            onMode={(mode) => {
              form.setValue('directionMode', mode, touched);
            }}
            onDirections={(ids) => {
              form.setValue('directionIds', ids, touched);
            }}
          />
          <div className="role-grants">
            <h3>Права</h3>
            <p className="role-level-line">
              Выдавайте только то, что нужно для работы. Уровень учётной записи:{' '}
              <LevelBadge level={role?.isSystem ? 'SERVER' : changes.level} />{' '}
              {LEVEL_WHO[role?.isSystem ? 'SERVER' : changes.level]}
            </p>
            {catalog.sections.map((section) => (
              <GrantSection
                key={section.code}
                catalog={catalog}
                section={section}
                grants={values.grants}
                missing={changes.missing}
                readOnly={readOnly}
                onChange={(grants) => {
                  form.setValue('grants', grants, touched);
                }}
              />
            ))}
          </div>
        </div>
        {!readOnly && (
          <div className="role-editor-footer">
            <div className="role-editor-status">
              <strong>{changes.summary}</strong>
              {changes.warning && (
                <span className="warning-text">{changes.warning}</span>
              )}
            </div>
            <div className="button-row">
              {role && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setDialog('archive');
                  }}
                >
                  {role.isActive ? 'В архив' : 'Восстановить'}
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={role !== null && !changes.dirty}
                onClick={() => {
                  if (role) form.reset(initial);
                  else onCancelNew();
                }}
              >
                {role ? 'Отменить изменения' : 'Отменить'}
              </Button>
              <Button type="submit" disabled={!changes.dirty}>
                Сохранить
              </Button>
            </div>
          </div>
        )}
      </Form>

      {dialog === 'save' && (
        <SaveRoleModal
          catalog={catalog}
          role={role}
          values={values}
          onClose={() => {
            setDialog(null);
          }}
          onSaved={(saved) => {
            setDialog(null);
            toast.success(
              `Роль «${saved.name}» сохранена. Изменение и основание записаны в журнал доступов.`,
            );
            onSaved(saved);
          }}
        />
      )}
      {role && dialog === 'archive' && (
        <ArchiveRoleModal
          role={role}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {role && dialog === 'assign' && (
        <AssignRoleModal
          role={role}
          onClose={() => {
            setDialog(null);
          }}
          onAssigned={(result) => {
            setDialog(null);
            toast.success(
              `Роль «${role.name}» выдана: ${result.user.fullName}. Записано в журнал доступов.`,
            );
            if (result.oneTimePassword) setPassword(result);
          }}
        />
      )}
      {password?.oneTimePassword && (
        <OneTimePasswordModal
          fullName={password.user.fullName}
          email={password.user.email}
          password={password.oneTimePassword}
          onClose={() => {
            setPassword(null);
          }}
        />
      )}
    </section>
  );
}
