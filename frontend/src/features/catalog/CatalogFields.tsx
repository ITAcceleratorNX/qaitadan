import { useQuery } from '@tanstack/react-query';
import {
  useFormContext,
  type Control,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { employeeRoleLabel } from '../../shared/ui/MemberBadge';
import { FieldRow, SelectField, TextField } from '../../shared/ui/form';
import { activeEmployeesQuery } from '../employees/api';
import { selectable, useReferences } from '../references/ReferencesContext';

type CatalogFieldValues = {
  directionId: string;
  responsibleEmployeeId: string;
  validFrom: string;
  validTo: string;
};

type SavedLinks = {
  direction: { id: string } | null;
  responsibleEmployee: {
    id: string;
    fullName: string;
    position: string | null;
    category: string;
  } | null;
} | null;

/**
 * Направление, ответственный и срок действия — общие поля услуги и пакета.
 * Внутри формы с этими полями: берёт её из контекста.
 */
export function CatalogFields({ saved }: { saved: SavedLinks }) {
  const { control } = useFormContext<CatalogFieldValues>();
  const { directions } = useReferences();
  const { data: employees = [] } = useQuery(activeEmployeesQuery);

  // Прежний ответственный мог уйти в архив: он остаётся в списке
  const current = saved?.responsibleEmployee;
  const people = [
    ...(current && !employees.some(({ id }) => id === current.id)
      ? [current]
      : []),
    ...employees,
  ];

  return (
    <>
      <FieldRow>
        <SelectField
          control={control}
          name="directionId"
          label="Направление"
          options={selectable(
            directions,
            saved?.direction?.id,
            'Все направления',
          )}
        />
        <SelectField
          control={control}
          name="responsibleEmployeeId"
          label="Ответственный сотрудник"
          options={[
            { value: '', label: 'Не назначен' },
            ...people.map((person) => ({
              value: person.id,
              label: `${person.fullName} · ${employeeRoleLabel(person)}`,
            })),
          ]}
        />
      </FieldRow>
      <FieldRow>
        <TextField
          control={control}
          name="validFrom"
          label="Действует с"
          type="date"
        />
        <TextField
          control={control}
          name="validTo"
          label="Действует по"
          type="date"
        />
      </FieldRow>
    </>
  );
}

/** Плановый объём: число и единица работ. */
export function VolumeFields<T extends FieldValues>({
  control,
  volume,
  workUnitId,
  savedWorkUnitId,
}: {
  control: Control<T>;
  volume: Path<T>;
  workUnitId: Path<T>;
  savedWorkUnitId: string | undefined;
}) {
  const { workUnits } = useReferences();
  return (
    <FieldRow>
      <TextField
        control={control}
        name={volume}
        label="Плановый объём"
        inputMode="decimal"
        placeholder="Например, 8"
      />
      <SelectField
        control={control}
        name={workUnitId}
        label="Единица работ"
        options={selectable(workUnits, savedWorkUnitId, 'Не указана')}
      />
    </FieldRow>
  );
}
