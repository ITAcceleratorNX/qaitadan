import { useQueries } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  DirectionResponse,
  EnumLabelsResponse,
  ReferenceResponse,
} from '../../shared/api/schema';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import type { SelectOption } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';
import { directionsQuery, enumLabelsQuery, workUnitsQuery } from './api';

/** Группа подписей фиксированных значений: serviceType, employeeCategory, … */
export type EnumName = keyof EnumLabelsResponse;

type ReferencesValue = {
  /** Вместе с архивными */
  directions: DirectionResponse[];
  workUnits: ReferenceResponse[];
  /** Русская подпись значения; если её нет — код */
  label: (name: EnumName, code: string) => string;
  options: (name: EnumName) => SelectOption[];
  /** Направления, в которых работают роли пользователя */
  ownDirections: DirectionResponse[];
  /** Выбранное направление; undefined — все */
  directionId: string | undefined;
  selectDirection: (id: string | undefined) => void;
};

const ReferencesContext = createContext<ReferencesValue | null>(null);

const STORAGE_KEY = 'qaitadan-direction';

/**
 * Справочники и выбранное направление для всех экранов. Направление только отбирает
 * записи для удобства: что пользователь может видеть, решает backend.
 */
export function ReferencesProvider({ children }: { children: ReactNode }) {
  const { user, can, roles } = useAuth();
  const enabled = can('references.read');
  const [selected, setSelected] = useState(localStorage.getItem(STORAGE_KEY));
  const [directionsResult, workUnitsResult, labelsResult] = useQueries({
    queries: [
      { ...directionsQuery, enabled },
      { ...workUnitsQuery, enabled },
      { ...enumLabelsQuery, enabled },
    ],
  });

  const value = useMemo<ReferencesValue>(() => {
    const directions = directionsResult.data ?? [];
    const labels: Partial<EnumLabelsResponse> = labelsResult.data ?? {};

    // Закрытая роль не даёт прав, поэтому не открывает и направления
    const assignments = (user?.roles ?? []).filter(
      ({ role }) => roles.find(({ code }) => code === role)?.level !== 'CLOSED',
    );
    const worksEverywhere = assignments.some((a) => a.directionIds === null);
    const ownDirections = directions.filter(
      ({ id, isActive }) =>
        isActive &&
        (worksEverywhere ||
          assignments.some((a) => a.directionIds?.includes(id))),
    );
    // Единственное направление выбрано всегда, а сохранённое могло стать недоступным
    const only = ownDirections.length === 1 ? ownDirections[0] : undefined;
    const saved = ownDirections.find(({ id }) => id === selected);

    return {
      directions,
      workUnits: workUnitsResult.data ?? [],
      label: (name, code) =>
        labels[name]?.find((item) => item.code === code)?.labelRu ?? code,
      options: (name) =>
        (labels[name] ?? []).map(({ code, labelRu }) => ({
          value: code,
          label: labelRu,
        })),
      ownDirections,
      directionId: (only ?? saved)?.id,
      selectDirection: (id) => {
        localStorage.setItem(STORAGE_KEY, id ?? '');
        setSelected(id ?? null);
      },
    };
  }, [
    directionsResult.data,
    workUnitsResult.data,
    labelsResult.data,
    user,
    roles,
    selected,
  ]);

  const failed = [directionsResult, workUnitsResult, labelsResult].find(
    (result) => result.error,
  );
  if (failed) return <ErrorBanner error={failed.error} />;
  const loading = [directionsResult, workUnitsResult, labelsResult].some(
    (result) => result.isPending,
  );
  if (enabled && loading) return <Loading />;

  return (
    <ReferencesContext.Provider value={value}>
      {children}
    </ReferencesContext.Provider>
  );
}

export function useReferences() {
  const value = useContext(ReferencesContext);
  if (!value) {
    throw new Error('useReferences must be used within ReferencesProvider');
  }
  return value;
}

/**
 * Варианты для выпадающего списка: действующие записи и та, что уже выбрана, даже если
 * она в архиве. Так карточку можно сохранить, не меняя это поле.
 */
export function selectable(
  records: { id: string; name: string; isActive: boolean }[],
  currentId: string | undefined,
  emptyLabel: string,
): SelectOption[] {
  return [
    { value: '', label: emptyLabel },
    ...records
      .filter(({ id, isActive }) => isActive || id === currentId)
      .map(({ id, name, isActive }) => ({
        value: id,
        label: isActive ? name : `${name} (архив)`,
      })),
  ];
}
