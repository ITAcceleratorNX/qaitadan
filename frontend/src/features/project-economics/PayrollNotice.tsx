import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { SENSITIVE } from '../../shared/api/sensitive';
import { useAuth } from '../auth/AuthContext';
import type { Project } from '../projects/api';
import { economicsApi, type EconomicsDetail } from './api';
import { money } from './format';

type Actual = EconomicsDetail['actual'];
interface Track {
  seen?: EconomicsDetail;
  /** Последний показатель до обновления */
  before?: Actual;
  updating: boolean;
  change?: { before: Actual; after: Actual };
}

/** Что изменилось между последним готовым расчётом и новым. */
function next(track: Track, seen: EconomicsDetail): Track {
  const freshness = seen.adwave?.freshness;
  if (freshness === 'UPDATING')
    return { seen, before: track.before, updating: true };
  const done = track.updating && track.before && freshness !== 'FAILED';
  return {
    seen,
    before: seen.actual,
    updating: false,
    change:
      done && track.before
        ? { before: track.before, after: seen.actual }
        : track.change,
  };
}

/**
 * После сохранения проекта, команды или оценки (ТЗ 2.5 §6): начисления обновляются, затем
 * результат. Только с правом на экономику проекта; остальные видят лишь итог сохранения.
 */
export function PayrollNotice({ project }: { project: Project }) {
  const { can } = useAuth();
  const cache = useQueryClient();
  const periodId = project.latestPeriod?.id;
  const [track, setTrack] = useState<Track>({ updating: false });
  const { data } = useQuery({
    ...SENSITIVE,
    // Ключ внутри проектов: любое сохранение в карточке перечитывает состояние
    queryKey: ['projects', project.id, 'payroll-notice', periodId],
    queryFn: ({ signal }) => economicsApi.get(periodId ?? '', signal),
    enabled:
      project.rules?.adwavePay === true &&
      Boolean(periodId) &&
      can('project.finance.read'),
    refetchInterval: (q) =>
      q.state.data?.adwave?.freshness === 'UPDATING' ? 2_000 : false,
  });
  if (data && data !== track.seen) setTrack(next(track, data));
  const { change } = track;
  useEffect(() => {
    if (change) void cache.invalidateQueries({ queryKey: economicsApi.key });
  }, [change, cache]);

  const freshness = data?.adwave?.freshness;
  if (freshness === 'UPDATING')
    return (
      <p className="hint" role="status">
        Сохранено. Начисления обновляются…
      </p>
    );
  if (freshness === 'FAILED')
    return (
      <p className="hint is-warning" role="status">
        Изменения сохранены, но начисления обновить не удалось: показан прежний
        результат. Повторить можно в «Финансы → Зарплата AdWave».
      </p>
    );
  if (!change) return null;
  const row = (a?: string | null, b?: string | null) =>
    `${a ? money(a) : 'не рассчитано'} → ${b ? money(b) : 'не рассчитано'}`;
  return (
    <p className="hint" role="status">
      Начисления обновлены. ФОТ:{' '}
      {row(change.before.fotTotal, change.after.fotTotal)}; маржа:{' '}
      {row(change.before.margin, change.after.margin)}.
    </p>
  );
}
