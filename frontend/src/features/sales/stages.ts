import type { DealResponse } from '../../shared/api/schema';

export type DealStage = NonNullable<DealResponse['stage']>;

/** Девять этапов воронки по порядку (бизнес-процесс, этап 1). */
export const DEAL_STAGES = [
  'NEW_LEAD',
  'QUALIFICATION',
  'FIRST_CALL',
  'PROJECT_CALCULATION',
  'INDIVIDUAL_PROPOSAL',
  'SECOND_CALL',
  'FINAL_PROPOSAL',
  'CONTRACT_APPROVAL',
  'CONTRACT_SIGNED',
] as const satisfies readonly DealStage[];

/** Номер этапа в процессе: «1.4». */
export const stageNumber = (stage: DealStage) =>
  `1.${String(DEAL_STAGES.indexOf(stage) + 1)}`;

const index = (stage: DealStage) => DEAL_STAGES.indexOf(stage);

/** Внешние данные (расчёт, КП вне CRM) отмечают на 1.4–1.7. */
export const externalDataAt = (stage: DealStage) =>
  index(stage) >= index('PROJECT_CALCULATION') &&
  index(stage) <= index('FINAL_PROPOSAL');

/** Калькулятор проекта: с 1.4; менять можно до 1.6, дальше — только история. */
export const calculationAt = (stage: DealStage) =>
  index(stage) >= index('PROJECT_CALCULATION');

/** С 1.4 у сделки должно быть направление. */
export const needsDirection = (stage: DealStage) =>
  index(stage) >= index('PROJECT_CALCULATION');

/**
 * Следующий этап, на который РОП переводит сам. Переходы только по порядку;
 * 1.9 «Договор подписан» ставит договорный модуль, а не воронка.
 */
export function nextStage(stage: DealStage): DealStage | null {
  const next = DEAL_STAGES[index(stage) + 1];
  return next && next !== 'CONTRACT_SIGNED' ? next : null;
}

/** Отказ возможен на 1.1–1.7; с согласования договора — нет. */
export const canLoseAt = (stage: DealStage) =>
  index(stage) < index('CONTRACT_APPROVAL');

/** Править сделку можно на 1.1–1.7. */
export const editableAt = canLoseAt;

/**
 * Что фиксируется на этапе. На 1.4–1.7 результаты внешние: расчёт и КП пока делаются
 * вне CRM, и это надо видеть в карточке.
 */
export const STAGE_HINTS: Record<DealStage, string> = {
  NEW_LEAD: 'Заявка зарегистрирована, назначен ответственный.',
  QUALIFICATION: 'Результат проверки заявки и заметки.',
  FIRST_CALL: 'Потребность клиента и итоги первого созвона.',
  PROJECT_CALCULATION:
    'Направление выбрано. Рассчитайте проект в блоке «Расчёт проекта» и зафиксируйте версию — без неё на 1.5 не перейти.',
  INDIVIDUAL_PROPOSAL:
    'КП отправлено клиенту вне CRM — отметьте это комментарием при переходе.',
  SECOND_CALL: 'Итоги обсуждения и корректировки.',
  FINAL_PROPOSAL:
    'Зафиксируйте подтверждённые клиентом сумму и объём работ — без этого договор не согласовать.',
  CONTRACT_APPROVAL:
    'Сделка передана на согласование договора. Отказ на этом этапе невозможен.',
  CONTRACT_SIGNED: 'Договор подписан бухгалтером.',
};
