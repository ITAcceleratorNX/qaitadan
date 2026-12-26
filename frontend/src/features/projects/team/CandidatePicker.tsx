import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import {
  useController,
  useWatch,
  type Control,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { SelectField } from '../../../shared/ui/form';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import {
  ADWAVE_ROLES_HINT,
  projectRolesFor,
  projectRolesQuery,
  teamApi,
  teamKey,
} from '../teamApi';

type PickerValues = FieldValues & { projectRoleId: string; employeeId: string };

/**
 * Роль и специалист для неё. Список строит сервер: подходящие по специализации люди
 * направления (тимлиду — только его таргетологи) и сколько у них проектов. Норматив —
 * ориентир, назначить сверх него можно.
 */
export function CandidatePicker<T extends PickerValues>({
  control,
  projectId,
  adwave = false,
  target,
  exclude,
  fixedRole = false,
}: {
  control: Control<T>;
  projectId: string;
  /** Проект с оплатой AdWave: только роли, которым он платит */
  adwave?: boolean;
  /** Тимлид Adwave: только свои таргетологи */
  target: boolean;
  /** Кого не предлагать: например, заменяемого */
  exclude?: string;
  /** Роль задана заранее (передача): выбирается только специалист */
  fixedRole?: boolean;
}) {
  const id = useId();
  const roleId = useWatch({
    control,
    name: 'projectRoleId' as Path<T>,
  }) as string;
  const { field, fieldState } = useController({
    control,
    name: 'employeeId' as Path<T>,
  });
  const { data: roles = [] } = useQuery(projectRolesQuery);
  const candidates = useQuery({
    queryKey: [...teamKey(projectId), 'candidates', roleId, target],
    queryFn: ({ signal }) =>
      teamApi.candidates(
        projectId,
        roleId,
        target,
        { page: 1, limit: 100 },
        signal,
      ),
    enabled: Boolean(roleId),
  });
  const people = (candidates.data?.items ?? []).filter(
    ({ employeeId }) => employeeId !== exclude,
  );
  return (
    <>
      {!fixedRole && (
        <SelectField
          control={control}
          name={'projectRoleId' as Path<T>}
          label="Роль в проекте"
          required
          options={projectRolesFor(roles, adwave).map(
            ({ id: value, name }) => ({ value, label: name }),
          )}
          onSelect={() => {
            field.onChange('');
          }}
        />
      )}
      {!fixedRole && adwave && <p className="hint">{ADWAVE_ROLES_HINT}</p>}
      {roleId && (
        <fieldset className="field" aria-describedby={`${id}-error`}>
          <legend className="field-label">Специалист *</legend>
          {candidates.isPending && <Loading />}
          <ErrorBanner error={candidates.error} />
          {!candidates.isPending && people.length === 0 && (
            <p className="hint">Подходящих специалистов нет.</p>
          )}
          <ul className="plain-list candidate-list">
            {people.map((person) => (
              <li key={person.employeeId}>
                <label className="check-line">
                  <input
                    type="radio"
                    name={id}
                    value={person.employeeId}
                    checked={field.value === person.employeeId}
                    onChange={() => {
                      field.onChange(person.employeeId);
                    }}
                  />
                  <span>
                    <strong>{person.fullName}</strong>
                    {person.position && (
                      <span className="muted-line"> · {person.position}</span>
                    )}
                    <span className="muted-line">
                      {' '}
                      · проектов: {person.activeProjects}
                      {person.maxActiveProjects &&
                        ` из ${person.maxActiveProjects} по нормативу`}
                    </span>
                    {person.visibleProjects.length > 0 && (
                      <span className="muted-line">
                        {' '}
                        ({person.visibleProjects.map((p) => p.name).join(', ')})
                      </span>
                    )}
                  </span>
                </label>
                {person.inProject && (
                  <StatusBadge tone="info">Уже в проекте</StatusBadge>
                )}
              </li>
            ))}
          </ul>
          {fieldState.error?.message && (
            <div className="field-error" id={`${id}-error`}>
              {fieldState.error.message}
            </div>
          )}
        </fieldset>
      )}
    </>
  );
}
