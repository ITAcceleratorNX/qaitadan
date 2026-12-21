/**
 * Кто распределяет команду: опер. директор сам назначает исполнителей или передаёт
 * проект тимлидам. Правило хранится в направлении, поэтому ветвлений по его коду нет (ADR-4).
 */
export const TEAM_ASSIGNMENT_MODES = [
  'OPERATIONS_DIRECTOR',
  'TEAM_LEADS',
] as const;

export type TeamAssignmentMode = (typeof TEAM_ASSIGNMENT_MODES)[number];

/**
 * Роли в проекте, по кодам которых работают правила задач и пролонгации (§19.1 №31).
 * Их можно переименовать, но нельзя отправить в архив.
 */
export const SYSTEM_PROJECT_ROLES = [
  'OPERATIONS_MARKETER',
  'TEAM_LEAD',
  'TARGETOLOGIST',
  'SMM',
  'DESIGNER',
  'VIDEOGRAPHER',
  'VIDEO_EDITOR',
  'WEB_DEVELOPER',
  // Условия оплаты AdWave (ТЗ 2.1): индивидуальный процент копирайтера
  'COPYWRITER',
] as const;
