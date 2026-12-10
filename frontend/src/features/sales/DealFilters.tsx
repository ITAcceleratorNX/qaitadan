import { DateInput } from '../../shared/ui/DateInput';
import { useQuery } from '@tanstack/react-query';
import { Select } from '../../shared/ui/Select';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { DEALS_KEY, dealsApi, type DealFilter, type DealStatus } from './api';
import { DEAL_STAGES, type DealStage } from './stages';

/** Фильтры раздела, кроме поиска: этап и статус — только в таблице. */
export type DealFilters = {
  responsibleUserId: string;
  createdFrom: string;
  createdTo: string;
  stage: DealStage | '';
  status: DealStatus | '';
};
export const DEFAULT_FILTERS: DealFilters = {
  responsibleUserId: '',
  createdFrom: '',
  createdTo: '',
  stage: '',
  status: 'OPEN',
};

/** Ответственный и период действуют и на воронку, и на таблицу. */
export function commonFilter(filters: DealFilters): DealFilter {
  return {
    responsibleUserId: filters.responsibleUserId || undefined,
    createdFrom: filters.createdFrom || undefined,
    createdTo: filters.createdTo || undefined,
  };
}

/**
 * Ответственные — из видимых сделок: отдельного права на список сотрудников
 * руководству продаж не нужно. РОП видит только свои сделки, выбор ему не нужен.
 */
function useResponsibles(enabled: boolean) {
  const { directionId } = useReferences();
  const { data = [] } = useQuery({
    queryKey: [...DEALS_KEY, 'responsibles', directionId],
    queryFn: ({ signal }) => dealsApi.all({ directionId }, signal),
    enabled,
    staleTime: 60_000,
  });
  const names = new Map<string, string>();
  for (const deal of data) {
    if (deal.responsibleUserId && deal.responsibleName)
      names.set(deal.responsibleUserId, deal.responsibleName);
  }
  return [...names]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'));
}

export function DealFilterFields({
  value,
  onChange,
  table,
}: {
  value: DealFilters;
  onChange: (value: DealFilters) => void;
  table: boolean;
}) {
  const { scopesOf } = useAuth();
  const { label } = useReferences();
  const seesOthers = scopesOf('deal.read').some(
    (scope) => scope !== 'RESPONSIBLE',
  );
  const responsibles = useResponsibles(seesOthers);
  const set = (patch: Partial<DealFilters>) => {
    onChange({ ...value, ...patch });
  };
  return (
    <>
      {seesOthers && (
        <Select
          aria-label="Ответственный"
          value={value.responsibleUserId}
          onChange={(responsibleUserId) => {
            set({ responsibleUserId });
          }}
          options={[{ value: '', label: 'Все ответственные' }, ...responsibles]}
        />
      )}
      <div className="filter-date">
        <span>Создана с</span>
        <DateInput
          label="Создана с"
          value={value.createdFrom}
          max={value.createdTo || undefined}
          onValueChange={(createdFrom) => {
            set({ createdFrom });
          }}
        />
      </div>
      <div className="filter-date">
        <span>по</span>
        <DateInput
          label="Создана по"
          value={value.createdTo}
          min={value.createdFrom || undefined}
          onValueChange={(createdTo) => {
            set({ createdTo });
          }}
        />
      </div>
      {table && (
        <>
          <Select
            aria-label="Этап"
            value={value.stage}
            onChange={(stage) => {
              set({ stage: stage as DealStage | '' });
            }}
            options={[
              { value: '', label: 'Все этапы' },
              ...DEAL_STAGES.map((code) => ({
                value: code,
                label: label('dealStage', code),
              })),
            ]}
          />
          <Select
            aria-label="Статус"
            value={value.status}
            onChange={(status) => {
              set({ status: status as DealStatus | '' });
            }}
            options={[
              { value: '', label: 'Все статусы' },
              ...(['OPEN', 'WON', 'LOST'] as const).map((code) => ({
                value: code,
                label: label('dealStatus', code),
              })),
            ]}
          />
        </>
      )}
    </>
  );
}
