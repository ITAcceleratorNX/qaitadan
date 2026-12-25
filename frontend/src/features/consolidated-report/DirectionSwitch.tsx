import { Link, useSearchParams } from 'react-router-dom';
import { useReferences } from '../references/ReferencesContext';

export type ReportTab = 'projects' | 'accruals';
export const CONSOLIDATED = '/finance/consolidated-report';

/** Что переходит в отчёт другого направления: проект и человек там свои. */
const SHARED = ['from', 'to', 'month', 'data', 'negative', 'below'];

/**
 * Направление отчёта (ТЗ 4.1 §3). У одного направления открывается его прежний отчёт с теми же
 * датами; у начислений Production своего отчёта нет, и его показывает сводный.
 */
export function DirectionSwitch({
  tab,
  current,
}: {
  tab: ReportTab;
  /** all — оба направления; иначе ID или вид отчёта, на котором стоит переключатель */
  current: string;
}) {
  const [params] = useSearchParams();
  const { ownDirections } = useReferences();
  const production = ownDirections.filter((d) => !d.adwavePay);
  if (ownDirections.length === 0) return null;
  const link = (path: string, extra: Record<string, string> = {}) => {
    const next = new URLSearchParams({ tab, ...extra });
    for (const key of SHARED) {
      const value = params.get(key);
      if (value) next.set(key, value);
    }
    return `${path}?${next.toString()}`;
  };
  const items = [
    {
      id: 'all',
      // Доступно одно направление: рядом с его подробным отчётом — сводный вид
      name: ownDirections.length > 1 ? 'Оба направления' : 'Сводный вид',
      to: link(CONSOLIDATED),
    },
    ...ownDirections.map((d) => {
      const own = d.adwavePay
        ? '/finance/adwave-report'
        : tab === 'projects' && production.length === 1
          ? '/finance/production-report'
          : null;
      const kind = d.adwavePay ? 'ADWAVE' : 'PRODUCTION';
      return {
        id: d.id,
        name: d.name,
        to: own ? link(own) : link(CONSOLIDATED, { direction: d.id }),
        active: current === d.id || current === kind,
      };
    }),
  ];
  return (
    <nav className="direction-switch" aria-label="Направление отчёта">
      {items.map((item) => {
        const active = 'active' in item ? item.active : current === item.id;
        return (
          <Link
            key={item.id}
            to={item.to}
            className={active ? 'is-active' : undefined}
            aria-current={active ? 'page' : undefined}
          >
            {item.name}
          </Link>
        );
      })}
    </nav>
  );
}
