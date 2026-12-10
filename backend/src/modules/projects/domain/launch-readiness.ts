/**
 * Готовность подписанного договора к запуску проекта (ADR-27, D1). Одна функция для
 * запуска по сигналу, ручного повтора и списка «Ожидают запуска»: проблемы везде одинаковые,
 * а недостающие значения никогда не подставляются.
 */
export type LaunchProblemCode =
  | 'PROJECT_LAUNCH_START_MISSING'
  | 'PROJECT_PERIOD_REQUIRED'
  | 'PROJECT_LAUNCH_SCOPE_EMPTY'
  | 'PROJECT_LAUNCH_UNIT_MISSING';
export interface LaunchProblem {
  readonly code: LaunchProblemCode;
  readonly itemId?: string;
}
export interface LaunchSource {
  readonly signedOn: string | null;
  readonly version: {
    readonly startsOn: string | null;
    readonly endsOn: string | null;
    readonly periodLength: number | null;
    readonly periodUnit: 'MONTH' | 'DAY' | null;
    readonly items: readonly {
      readonly id: string;
      readonly workUnitId?: string | null;
      readonly volume?: string | null;
    }[];
  };
}
/** Даты, которые опер. директор указал при ручном повторе запуска. */
export interface LaunchOverrides {
  readonly startsOn?: string;
  readonly endsOn?: string;
}

/** Начало первого периода (решение ПМ В1): дата из договора, иначе дата подписания. */
export function launchStart(
  source: LaunchSource,
  overrides: LaunchOverrides = {},
): string | null {
  return overrides.startsOn ?? source.version.startsOn ?? source.signedOn;
}

export function assessLaunchReadiness(
  source: LaunchSource,
  overrides: LaunchOverrides = {},
): LaunchProblem[] {
  const { version } = source;
  const problems: LaunchProblem[] = [];
  if (!launchStart(source, overrides))
    problems.push({ code: 'PROJECT_LAUNCH_START_MISSING' });
  const hasEnd =
    Boolean(overrides.endsOn) ||
    Boolean(version.periodLength && version.periodUnit) ||
    Boolean(version.endsOn);
  if (!hasEnd) problems.push({ code: 'PROJECT_PERIOD_REQUIRED' });
  if (version.items.length === 0)
    problems.push({ code: 'PROJECT_LAUNCH_SCOPE_EMPTY' });
  // Объём без единицы работ нельзя распределить между исполнителями
  for (const item of version.items)
    if (item.volume && !item.workUnitId)
      problems.push({ code: 'PROJECT_LAUNCH_UNIT_MISSING', itemId: item.id });
  return problems;
}
