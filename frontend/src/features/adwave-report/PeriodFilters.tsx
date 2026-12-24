import { today } from '../../shared/lib/format';
import { DateInput } from '../../shared/ui/DateInput';
import { FilterSelect } from '../../shared/ui/FilterBar';
import type { ProjectsFilter } from './api';
import { options } from './format';
import { isDate, useReportParams } from './useReportParams';

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const monthEnd = (date: string) => {
  const [year = 0, month = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
};

const KEYS = [
  'project',
  'responsible',
  'data',
  'negative',
  'below',
  'from',
  'to',
];
type Options = readonly { id: string; name: string }[];

/** Отбор договорных периодов в адресе: одинаков в отчётах AdWave и Production. */
export function usePeriodFilters() {
  const { get, update } = useReportParams();
  const from = isDate(get('from')) ? get('from') : monthStart(today());
  const to = isDate(get('to')) ? get('to') : monthEnd(from);
  const complete = get('data');
  const filter: ProjectsFilter = {
    from,
    to,
    ...(get('project') && { projectId: get('project') }),
    ...(get('responsible') && { responsibleUserId: get('responsible') }),
    ...((complete === 'COMPLETE' || complete === 'INCOMPLETE') && {
      completeness: complete,
    }),
    ...(get('negative') && { negativeMargin: true }),
    ...(get('below') && { belowPlan: true }),
  };
  // Любая правка отбора возвращает на первую страницу
  const set = (values: Record<string, string>) => {
    update({ ...values, ppage: '' });
  };
  const reset = KEYS.some((key) => get(key))
    ? () => {
        set(Object.fromEntries(KEYS.map((key) => [key, ''])));
      }
    : undefined;
  return { get, update, set, reset, from, to, filter };
}

export function PeriodFilters({
  state: { get, set, from, to },
  summary,
}: {
  state: ReturnType<typeof usePeriodFilters>;
  summary: { projects: Options; responsibles: Options } | undefined;
}) {
  return (
    <>
      <span className="field-inline report-range">
        Начало договорного периода с
        <DateInput
          label="Начало договорного периода с"
          value={from}
          max={to}
          onValueChange={(value) => {
            if (value) set({ from: value, to });
          }}
        />
      </span>
      <span className="field-inline report-range">
        по
        <DateInput
          label="Начало договорного периода по"
          value={to}
          min={from}
          onValueChange={(value) => {
            if (value) set({ from, to: value });
          }}
        />
      </span>
      <FilterSelect
        label="Проект"
        any="Все проекты"
        value={get('project')}
        onChange={(project) => {
          set({ project });
        }}
        options={options(summary?.projects)}
      />
      <FilterSelect
        label="Ответственный"
        any="Все ответственные"
        value={get('responsible')}
        onChange={(responsible) => {
          set({ responsible });
        }}
        options={options(summary?.responsibles)}
      />
      <FilterSelect
        label="Полнота данных"
        any="Любая полнота"
        value={get('data')}
        onChange={(data) => {
          set({ data });
        }}
        options={[
          { value: 'COMPLETE', label: 'Полные данные' },
          { value: 'INCOMPLETE', label: 'Есть пропуски' },
        ]}
      />
      <Check
        label="Отрицательная маржа"
        checked={Boolean(get('negative'))}
        onChange={(on) => {
          set({ negative: on ? '1' : '' });
        }}
      />
      <Check
        label="Ниже плана"
        checked={Boolean(get('below'))}
        onChange={(on) => {
          set({ below: on ? '1' : '' });
        }}
      />
    </>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="check-line">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {label}
    </label>
  );
}
