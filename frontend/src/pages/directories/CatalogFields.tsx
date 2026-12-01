import { useEffect, useState } from 'react';
import type { CatalogItem } from '../../api/catalog';
import { listEmployees, type Employee } from '../../api/employees';
import { fetchAll } from '../../api/page';
import { FieldRow, SelectField, TextField } from '../../components/fields';
import { employeeRoleLabel } from '../../components/MemberBadge';
import { today } from '../../format';
import { selectable, useReferences } from '../../references/ReferencesContext';

/** Значения общих полей услуги и пакета в форме; пустая строка — не указано. */
export type CatalogForm = {
  name: string;
  description: string;
  directionId: string;
  validFrom: string;
  validTo: string;
  responsibleEmployeeId: string;
};

/** Новая запись относится к направлению, которое выбрано в шапке. */
export function toCatalogForm(
  item: CatalogItem | null,
  directionId: string | undefined,
): CatalogForm {
  return {
    name: item?.name ?? '',
    description: item?.description ?? '',
    directionId: (item ? item.direction?.id : directionId) ?? '',
    validFrom: item ? (item.validFrom ?? '') : today(),
    validTo: item?.validTo ?? '',
    responsibleEmployeeId: item?.responsibleEmployee?.id ?? '',
  };
}

export function toCatalogBody(form: CatalogForm) {
  return {
    name: form.name,
    description: form.description || null,
    directionId: form.directionId || null,
    validFrom: form.validFrom || null,
    validTo: form.validTo || null,
    responsibleEmployeeId: form.responsibleEmployeeId || null,
  };
}

type CatalogFieldsProps = {
  item: CatalogItem | null;
  form: CatalogForm;
  onChange: (change: Partial<CatalogForm>) => void;
};

/** Направление, срок действия и ответственный. */
export function CatalogFields({ item, form, onChange }: CatalogFieldsProps) {
  const { directions } = useReferences();
  const [employees, setEmployees] = useState<Employee[]>([]);

  useEffect(() => {
    void fetchAll((page) => listEmployees({ status: 'active', ...page }))
      .then(setEmployees)
      .catch(() => setEmployees([]));
  }, []);

  // Прежний ответственный мог уйти в архив: он остаётся в списке
  const current = item?.responsibleEmployee;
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
          label="Направление"
          value={form.directionId}
          options={selectable(
            directions,
            item?.direction?.id,
            'Все направления',
          )}
          onChange={(directionId) => onChange({ directionId })}
        />
        <SelectField
          label="Ответственный сотрудник"
          value={form.responsibleEmployeeId}
          options={[
            { value: '', label: 'Не назначен' },
            ...people.map((person) => ({
              value: person.id,
              label: `${person.fullName} · ${employeeRoleLabel(person)}`,
            })),
          ]}
          onChange={(responsibleEmployeeId) =>
            onChange({ responsibleEmployeeId })
          }
        />
      </FieldRow>
      <FieldRow>
        <TextField
          label="Действует с"
          type="date"
          value={form.validFrom}
          onChange={(validFrom) => onChange({ validFrom })}
        />
        <TextField
          label="Действует по"
          type="date"
          value={form.validTo}
          onChange={(validTo) => onChange({ validTo })}
        />
      </FieldRow>
    </>
  );
}

/** Плановый объём: число и единица работ. */
export function VolumeFields({
  volume,
  workUnitId,
  currentWorkUnitId,
  onChange,
}: {
  volume: string;
  workUnitId: string;
  currentWorkUnitId: string | undefined;
  onChange: (change: { volume?: string; workUnitId?: string }) => void;
}) {
  const { workUnits } = useReferences();
  return (
    <FieldRow>
      <TextField
        label="Плановый объём"
        type="number"
        min={0}
        step="any"
        placeholder="Например, 8"
        value={volume}
        required={workUnitId !== ''}
        onChange={(value) => onChange({ volume: value })}
      />
      <SelectField
        label="Единица работ"
        value={workUnitId}
        options={selectable(workUnits, currentWorkUnitId, 'Не указана')}
        onChange={(id) => onChange({ workUnitId: id })}
      />
    </FieldRow>
  );
}
