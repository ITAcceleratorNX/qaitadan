import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { fetchAll } from '../api/page';
import {
  getEnumLabels,
  listDirections,
  listWorkUnits,
  type Direction,
  type EnumLabels,
  type WorkUnit,
} from '../api/references';
import { useAuth } from '../auth/AuthContext';
import type { SelectOption } from '../components/Select';

type ReferencesValue = {
  /** Вместе с архивными */
  directions: Direction[];
  workUnits: WorkUnit[];
  /** Русская подпись значения; если списка нет — его код */
  label: (enumName: string, code: string) => string;
  options: (enumName: string) => SelectOption[];
  /** Направления, в которых работают роли пользователя */
  ownDirections: Direction[];
  /** Выбранное направление; undefined — все */
  directionId: string | undefined;
  selectDirection: (id: string | undefined) => void;
};

const ReferencesContext = createContext<ReferencesValue | null>(null);

const STORAGE_KEY = 'qaitadan-direction';

type Loaded = {
  directions: Direction[];
  workUnits: WorkUnit[];
  labels: EnumLabels;
};

const loadReferences = async (): Promise<Loaded> => {
  const [directions, workUnits, labels] = await Promise.all([
    fetchAll(listDirections),
    fetchAll(listWorkUnits),
    getEnumLabels(),
  ]);
  return { directions, workUnits, labels };
};

/**
 * Справочники и выбранное направление для всех экранов. Направление только отбирает
 * записи для удобства: что пользователь может видеть, решает backend.
 */
export function ReferencesProvider({ children }: { children: ReactNode }) {
  const { user, can, roles } = useAuth();
  const canRead = can('references.read');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState(localStorage.getItem(STORAGE_KEY));

  useEffect(() => {
    if (!canRead) return;
    loadReferences()
      .then(setLoaded)
      .catch(() => setFailed(true));
  }, [canRead]);

  const value = useMemo<ReferencesValue>(() => {
    const { directions = [], workUnits = [], labels = {} } = loaded ?? {};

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
      workUnits,
      label: (enumName, code) =>
        labels[enumName]?.find((item) => item.code === code)?.labelRu ?? code,
      options: (enumName) =>
        (labels[enumName] ?? []).map(({ code, labelRu }) => ({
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
  }, [loaded, user, roles, selected]);

  if (failed) {
    return (
      <div className="error-banner" role="alert">
        Справочники не загрузились. Обновите страницу
      </div>
    );
  }
  if (canRead && !loaded) return <div className="state">Загрузка…</div>;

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
