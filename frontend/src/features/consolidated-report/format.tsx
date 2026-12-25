import { Button } from '../../shared/ui/Button';
import { StatusBadge, type Tone } from '../../shared/ui/Feedback';
import { Reasons as AdwaveReasons } from '../adwave-report/format';
import { Reasons as ProductionReasons } from '../production-economics/format';
import { money } from '../project-economics/format';
import type { Direction, PayRow, Reason } from './api';

const CONFLICT = 'PERIOD_IN_TWO_DIRECTIONS';

/** Почему значения нет: подписи и место исправления — у отчёта того же направления. */
export function Reasons({
  direction,
  reasons,
  brief = false,
}: {
  direction: Pick<Direction, 'kind'>;
  reasons: readonly Reason[];
  brief?: boolean;
}) {
  if (reasons.some((r) => r.code === CONFLICT))
    return (
      <div className={brief ? 'muted-line' : undefined}>
        Один период заявлен в двух направлениях: в итоги не входит, пока не
        исправлено направление договора в карточке проекта.
      </div>
    );
  return direction.kind === 'ADWAVE' ? (
    <AdwaveReasons reasons={reasons} brief={brief} />
  ) : (
    <ProductionReasons reasons={reasons} brief={brief} />
  );
}

/** Источник не ответил: второе направление остаётся на экране, общего итога нет. */
export function SourceProblem({
  directions,
  onRetry,
}: {
  directions: readonly { id: string; name: string; status: string }[];
  onRetry: () => unknown;
}) {
  const failed = directions.filter((d) => d.status === 'UNAVAILABLE');
  if (failed.length === 0) return null;
  return (
    <div className="hint is-warning" role="alert">
      <p>
        {failed.map((d) => d.name).join(', ')}: данные сейчас не загрузились.
        Остальное показано ниже, общего итога и выгрузки пока нет.
      </p>
      <Button variant="secondary" size="sm" onClick={() => void onRetry()}>
        Повторить
      </Button>
    </div>
  );
}

const PAY_STATE: Record<string, { label: string; tone: Tone }> = {
  CONFIRMED: { label: 'Подтверждено', tone: 'success' },
  PRELIMINARY: { label: 'Предварительно', tone: 'info' },
  NEEDS_REVIEW: { label: 'Требует уточнения', tone: 'warning' },
};
export const PAY_STATES = (
  ['CONFIRMED', 'PRELIMINARY', 'NEEDS_REVIEW'] as const
).map((value) => ({ value, label: PAY_STATE[value]?.label ?? value }));
export function PayState({ state }: { state: PayRow['state'] }) {
  const { label, tone } = PAY_STATE[state] ?? { label: state, tone: 'neutral' };
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

/** Почему у сотрудника нет суммы к выплате и что сделать. */
export const CONFLICT_TEXT: Record<PayRow['conflicts'][number], string> = {
  SALARY_TWICE:
    'Оклад включён в ведомости двух направлений. Выберите ведомость оклада в карточке сотрудника и обновите обе.',
  SALARY_UNDECIDED:
    'Не выбрано, какая ведомость учитывает общий оклад. Выберите её в карточке сотрудника.',
  SALARY_NOT_IN_HOME:
    'Оклад закреплён за направлением, но в его ведомости оклада нет. Проверьте направление оклада в карточке сотрудника.',
  STATEMENT_MISSING:
    'Нет ведомости одного из направлений: сумма к выплате появится вместе с ней.',
};
/** Сумма направления под именем: до ведомости — начисленное, а не выплата. */
export const directionAmount = (
  own: PayRow['directions'][number],
  byProject: boolean,
) => {
  if (byProject) return money(own.projectAmount);
  return own.payable === null
    ? `начислено ${money(own.accrued)}`
    : `к выплате ${money(own.payable)}`;
};
export const SALARY_PLACE: Record<
  PayRow['directions'][number]['salaryPlace'],
  string | null
> = {
  HERE: 'оклад учтён здесь',
  ELSEWHERE: 'оклад учтён отдельно',
  UNDECIDED: 'ведомость оклада не выбрана',
  NONE: null,
};
