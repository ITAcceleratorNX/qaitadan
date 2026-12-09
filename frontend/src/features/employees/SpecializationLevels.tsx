import { useQuery } from '@tanstack/react-query';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { Button } from '../../shared/ui/Button';
import { FieldRow, SelectField } from '../../shared/ui/form';
import { useReferences } from '../references/ReferencesContext';
import { specializationsQuery } from './api';
import type { EmployeeForm } from './schema';

/**
 * Специализации сотрудника из справочника с уровнем (ТЗ №3 §5.1). Новую можно
 * выбрать, только если она общая или есть в одном из направлений сотрудника;
 * уже сохранённая остаётся с пометкой.
 */
export function SpecializationLevels({ saved }: { saved: readonly string[] }) {
  const { control, formState } = useFormContext<EmployeeForm>();
  const { options } = useReferences();
  const { data: specializations = [] } = useQuery(specializationsQuery);
  const rows = useFieldArray({ control, name: 'specializations' });
  const [directionIds, chosen] = useWatch({
    control,
    name: ['directionIds', 'specializations'],
  });
  const fits = (ids: readonly string[]) =>
    ids.length === 0 || ids.some((id) => directionIds.includes(id));
  const choices = (current: string) => [
    { value: '', label: 'Выберите специализацию' },
    ...specializations
      .filter(
        ({ name, isActive, directionIds: ids }) =>
          name === current || saved.includes(name) || (isActive && fits(ids)),
      )
      .map(({ name, isActive, directionIds: ids }) => {
        const notes = [
          !isActive && 'архив',
          !fits(ids) && 'не подходит направлениям',
        ].filter(Boolean);
        return {
          value: name,
          label: notes.length ? `${name} (${notes.join(', ')})` : name,
        };
      }),
  ];
  const error = formState.errors.specializations?.message;

  return (
    <fieldset className="check-group">
      <legend>Специализации</legend>
      {error && <div className="field-error">{error}</div>}
      {rows.fields.map((field, index) => (
        <FieldRow key={field.id}>
          <SelectField
            control={control}
            name={`specializations.${index}.name`}
            label={`Специализация ${index + 1}`}
            options={choices(chosen[index]?.name ?? '')}
          />
          <div className="field-with-action">
            <SelectField
              control={control}
              name={`specializations.${index}.level`}
              label="Уровень"
              options={[
                { value: '', label: 'Не указан' },
                ...options('capacityLevel'),
              ]}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                rows.remove(index);
              }}
            >
              Убрать
            </Button>
          </div>
        </FieldRow>
      ))}
      <Button
        variant="secondary"
        icon="plus"
        onClick={() => {
          rows.append({ name: '', level: '' });
        }}
      >
        Добавить специализацию
      </Button>
      <p className="muted-line">
        Специализация — квалификация исполнителя, прав доступа она не даёт. Для
        административного персонала необязательна.
      </p>
    </fieldset>
  );
}
