import { useQuery } from '@tanstack/react-query';
import { useFormContext, useWatch } from 'react-hook-form';
import type { SpecializationResponse } from '../../shared/api/schema';
import { CheckboxGroupField } from '../../shared/ui/CheckboxGroupField';
import { specializationsQuery } from '../employees/api';
import { fitsDirection } from './rules';
import type { ServiceForm } from './schema';

/** Выбранные специализации, которые не подходят направлению услуги. */
export function misfits(
  specializations: readonly SpecializationResponse[],
  selected: readonly string[],
  directionId: string,
) {
  return specializations.filter(
    (item) => selected.includes(item.id) && !fitsDirection(item, directionId),
  );
}

/**
 * Требуемые специализации услуги (ТЗ №3 §4.1): несколько, только действующие
 * и подходящие направлению. Уже сохранённые остаются с пометкой, чтобы их
 * можно было снять.
 */
export function RequiredSpecializations({
  saved,
}: {
  saved: readonly string[];
}) {
  const { control } = useFormContext<ServiceForm>();
  const directionId = useWatch({ control, name: 'directionId' });
  const selected = useWatch({ control, name: 'specializationIds' });
  const { data, error, isPending } = useQuery(specializationsQuery);

  if (error) {
    return (
      <p className="hint">
        Список специализаций недоступен: на него нужно право просмотра
        сотрудников. Выбранные ранее специализации сохранятся без изменений.
      </p>
    );
  }
  if (isPending) return null;

  const options = data
    .filter(
      (item) =>
        selected.includes(item.id) ||
        (item.isActive && fitsDirection(item, directionId)),
    )
    .map((item) => {
      const notes = [
        !item.isActive && 'архив',
        !fitsDirection(item, directionId) && 'не подходит направлению',
      ].filter(Boolean);
      return {
        value: item.id,
        label: notes.length ? `${item.name} (${notes.join(', ')})` : item.name,
      };
    });
  const lost = saved.filter((id) => !data.some((item) => item.id === id));

  return (
    <>
      <CheckboxGroupField
        control={control}
        name="specializationIds"
        label="Требуемые специализации"
        options={options}
      />
      {options.length === 0 && (
        <p className="muted-line">Для этого направления специализаций нет.</p>
      )}
      {lost.length > 0 && (
        <p className="muted-line">
          Ещё выбрано недоступных специализаций: {lost.length}.
        </p>
      )}
    </>
  );
}
