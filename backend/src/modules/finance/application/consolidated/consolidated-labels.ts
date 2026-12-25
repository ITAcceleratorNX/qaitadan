import { ENUM_LABELS } from '../../../directory';
import {
  PERIOD_CONFLICT,
  STATEMENT_MISMATCH,
  type ConsolidatedReason,
  type DirectionKind,
  type PayConflict,
  type PaySection,
} from '../../domain/consolidated-report';
import { reasonLabel } from '../adwave-report-labels';
import { productionReasonLabel } from '../production-report-labels';

interface Label {
  readonly text: string;
  readonly fix: string;
}

/** Причина пропуска в экономике: подписи берутся у отчёта того же направления. */
export function periodReasonLabel(
  kind: DirectionKind,
  reason: ConsolidatedReason,
): Label {
  if (reason.code === PERIOD_CONFLICT)
    return {
      text: 'Один договорный период заявлен в двух направлениях',
      fix: 'Направление договора в карточке проекта',
    };
  return kind === 'ADWAVE'
    ? reasonLabel(reason)
    : productionReasonLabel(reason);
}

const CONFLICTS: Readonly<Record<PayConflict, Label>> = {
  SALARY_TWICE: {
    text: 'Оклад включён в ведомости двух направлений',
    fix: 'Направление оклада в карточке сотрудника, затем обе ведомости',
  },
  SALARY_UNDECIDED: {
    text: 'Не выбрано, какая ведомость учитывает общий оклад',
    fix: 'Направление оклада в карточке сотрудника',
  },
  SALARY_NOT_IN_HOME: {
    text: 'Оклад закреплён за направлением, но в его ведомости оклада нет',
    fix: 'Направление оклада в карточке сотрудника',
  },
  STATEMENT_MISSING: {
    text: 'Нет ведомости одного из направлений',
    fix: 'Сформировать ведомость месяца',
  },
};
export const conflictLabel = (code: PayConflict) => CONFLICTS[code];

/** Причина пропуска в начислениях: код блокера Production или пропуска расчёта AdWave. */
export function payIssueLabel(kind: DirectionKind | undefined, code: string) {
  if (code === STATEMENT_MISMATCH)
    return {
      text: 'Сумма частей не совпала с ведомостью',
      fix: 'Пересчитать месяц и обновить ведомость',
    };
  const blockers: Readonly<Record<string, string>> = ENUM_LABELS.accrualBlocker;
  return kind === 'ADWAVE'
    ? reasonLabel({ code })
    : {
        text: blockers[code] ?? code,
        fix: 'Финансы → Начисления Production',
      };
}

const KINDS: Readonly<Record<string, string>> = {
  ...ENUM_LABELS.accrualKind,
  PART: 'Ставка за период',
  PENALTY: 'Штраф',
  OPENING_BALANCE: 'Остаток прежнего реестра',
};
export const kindLabel = (kind: string) => KINDS[kind] ?? kind;

export const SECTION_LABELS: Readonly<Record<PaySection, string>> = {
  CURRENT: 'К выплате',
  INCOMING: 'К выплате: входящий остаток',
  FUTURE: 'Будущий остаток',
  SEPARATE: 'Учтён отдельно',
  UNDECIDED: 'Не определена ведомость',
};
export const RECIPIENT_LABELS = {
  EMPLOYEE: 'Сотрудник',
  PARTNER: 'Партнёр',
} as const;
